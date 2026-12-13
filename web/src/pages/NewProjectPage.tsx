import { Alert, Button, Group, SegmentedControl, Stack, Stepper, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft, IconArrowRight, IconCheck, IconFilePlus, IconPlus } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Annotation } from '../../../shared/annotation/schema';
import type {
  CreateProjectResponse,
  DraftCheckResponse,
  FileIssue,
  ProjectTemplate,
  TemplatesResponse,
} from '../../../shared/api';
import { api, ApiError, useApi } from '../api';
import { useCrumbs, useMyProjects } from '../components/Shell';
import { EmptyState, ModalityTile, Page, PageHeader, PageSkeleton, Section } from '../components/ui';
import { plural } from '../util';
import { viewPath } from '../views';
import { Workspace } from '../workspace/Workspace';

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

const ID = /^[a-z0-9][a-z0-9-]*$/;

/** What the data text should look like, from the data file's extension. */
function dataFormat(file: string): string {
  if (/\.jsonl$/i.test(file)) return 'JSON Lines';
  if (/\.json$/i.test(file)) return 'JSON list';
  return 'YAML list';
}

function TemplateCard({ template, onPick }: { template: ProjectTemplate; onPick: () => void }) {
  return (
    <UnstyledButton className="template-card" onClick={onPick} data-testid={`template-${template.from ?? 'blank'}`}>
      {template.from ? (
        <ModalityTile modality={template.modality} size={40} />
      ) : (
        <span className="modality-tile" style={{ width: 40, height: 40 }}>
          <IconPlus size={20} stroke={1.75} />
        </span>
      )}
      <div style={{ minWidth: 0 }}>
        <Text fw={600} truncate>
          {template.name}
        </Text>
        <Text size="sm" c="dimmed">
          {template.from ? plural(template.items, 'item') : 'Text'}
        </Text>
      </div>
    </UnstyledButton>
  );
}

/** The YAML, with its problems under it; a click on a problem selects its line. */
function DefinitionEditor({ value, onChange, issues }: { value: string; onChange: (v: string) => void; issues: FileIssue[] }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const goTo = (line: number) => {
    const area = ref.current;
    if (!area) return;
    const lines = value.split('\n');
    const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    area.focus();
    area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  };
  return (
    <Stack gap="sm">
      {issues.length > 0 && (
        <div className="issue-list" data-testid="yaml-issues">
          {issues.map((issue, i) => (
            <UnstyledButton key={i} className="issue-row" onClick={() => goTo(issue.line)}>
              <span className="issue-line tnum">{issue.line}</span>
              <Text size="sm" span>
                {issue.path && <span className="mono">{issue.path}: </span>}
                {issue.message}
              </Text>
            </UnstyledButton>
          ))}
        </div>
      )}
      <Textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        autosize
        minRows={22}
        maxRows={34}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        classNames={{ input: 'yaml-input' }}
        aria-label="project.yaml"
        wrap="off"
        data-testid="yaml-editor"
      />
    </Stack>
  );
}

/** The workspace the definition makes, filled with a sample item, to try out. */
function Preview({ check, stale }: { check: DraftCheckResponse | null; stale: boolean }) {
  const [value, setValue] = useState<Annotation>({});
  const shape = check?.definition ? JSON.stringify([check.definition.objects, check.definition.controls]) : '';
  // A new shape of answer starts empty.
  useEffect(() => setValue({}), [shape]);
  if (!check?.definition) return <EmptyState icon={IconFilePlus} title="No preview yet" compact />;
  const item = check.sample?.item ?? { id: 'sample', data: {} };
  return (
    <div className={stale ? 'preview preview-stale' : 'preview'} data-testid="preview">
      <Workspace
        key={shape}
        definition={check.definition}
        item={item}
        media={check.sample?.media ?? {}}
        value={value}
        onChange={(next) => setValue(next)}
      />
    </div>
  );
}

/**
 * A new project in three steps: pick what to start from, write the definition
 * while its workspace updates beside it, then add items and save.
 */
export function NewProjectPage() {
  useCrumbs([{ label: 'New project' }]);
  const navigate = useNavigate();
  const portal = useMyProjects();
  const { data, error } = useApi<TemplatesResponse>('/api/new-project/templates');
  const [step, setStep] = useState(0);
  const [template, setTemplate] = useState<ProjectTemplate | null>(null);
  const [yaml, setYaml] = useState('');
  const [check, setCheck] = useState<DraftCheckResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [idError, setIdError] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<'copy' | 'paste'>('copy');
  const [dataText, setDataText] = useState('');
  const [busy, setBusy] = useState(false);

  // Check the definition a moment after each change.
  useEffect(() => {
    if (!template) return;
    setChecking(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      api<DraftCheckResponse>('/api/new-project/check', { body: { yaml, from: template.from, data: template.data } }).then(
        (result) => {
          if (cancelled) return;
          setCheck((prev) => (result.definition ? result : prev ? { ...prev, issues: result.issues } : result));
          setChecking(false);
        },
        () => !cancelled && setChecking(false),
      );
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [yaml, template]);

  const name = check?.definition?.name ?? '';
  useEffect(() => {
    if (!idTouched) setId(slug(name));
  }, [name, idTouched]);

  if (error) {
    return (
      <Page>
        <Alert color="red" variant="light">
          {error.message}
        </Alert>
      </Page>
    );
  }
  if (!data) return <PageSkeleton />;

  const pick = (t: ProjectTemplate) => {
    setTemplate(t);
    setYaml(t.yaml);
    setCheck(null);
    setIdTouched(false);
    setDataMode(t.from ? 'copy' : 'paste');
    setDataText(t.data ?? '');
    setStep(1);
  };

  const issues = check?.issues ?? [];
  const valid = !checking && issues.length === 0 && !!check?.definition;
  const dataFile = check?.definition?.data.file ?? '';
  const needsData = dataMode === 'paste' && !dataText.trim();

  const create = async () => {
    if (!template) return;
    if (!ID.test(id)) {
      setIdError('Lowercase letters, digits and "-"');
      return;
    }
    setBusy(true);
    setIdError(null);
    try {
      const body = { id, yaml, from: dataMode === 'copy' ? template.from : null, data: dataMode === 'paste' ? dataText : null };
      const created = await api<CreateProjectResponse>('/api/projects', { body });
      portal.reload();
      notifications.show({ color: 'green', message: `${name} created` });
      navigate(viewPath(created.id, 'admin', 'setup'));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'id_taken') setIdError('Taken. Pick another id.');
      else notifications.show({ color: 'red', title: 'Not created', message: err instanceof ApiError ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page wide>
      <PageHeader title="New project" />
      <section className="section-card setup" data-testid="new-project">
        <Stepper active={step} onStepClick={(s) => s < step && setStep(s)} size="sm" className="setup-stepper">
          <Stepper.Step label="Start from" description={template?.name} data-testid="step-start">
            <div className="template-grid" data-testid="templates">
              {data.templates.map((t) => (
                <TemplateCard key={t.from ?? 'blank'} template={t} onPick={() => pick(t)} />
              ))}
            </div>
          </Stepper.Step>

          <Stepper.Step label="Definition" description="project.yaml" data-testid="step-definition">
            <div className="draft-split">
              <Section title={<span className="mono">project.yaml</span>} actions={<CheckState checking={checking} issues={issues.length} />}>
                <DefinitionEditor value={yaml} onChange={setYaml} issues={issues} />
              </Section>
              <Section title="Preview" testId="preview-card">
                <Preview check={check} stale={issues.length > 0 || checking} />
              </Section>
            </div>
            <Group justify="space-between" p="md" className="draft-footer">
              <Button variant="default" leftSection={<IconArrowLeft size={16} />} onClick={() => setStep(0)}>
                Back
              </Button>
              <Button size="md" disabled={!valid} rightSection={<IconArrowRight size={18} />} onClick={() => setStep(2)} data-testid="to-data">
                Continue
              </Button>
            </Group>
          </Stepper.Step>

          <Stepper.Step label="Items" description={dataMode === 'copy' && template?.from ? plural(template.items, 'item') : undefined} data-testid="step-items">
            <Stack gap="lg" p="lg" maw={760}>
              <TextInput
                label="Project id"
                value={id}
                onChange={(e) => {
                  setIdTouched(true);
                  setId(e.currentTarget.value.trim());
                  setIdError(null);
                }}
                leftSection={<Text size="sm" c="dimmed">/p/</Text>}
                leftSectionWidth={36}
                error={idError}
                classNames={{ input: 'mono' }}
                data-testid="project-id"
              />
              {template?.from && (
                <SegmentedControl
                  value={dataMode}
                  onChange={(v) => setDataMode(v as 'copy' | 'paste')}
                  data={[
                    { value: 'copy', label: `Copy ${plural(template.items, 'item')} from ${template.name}` },
                    { value: 'paste', label: 'Paste items' },
                  ]}
                  data-testid="data-mode"
                />
              )}
              {dataMode === 'paste' && (
                <Textarea
                  label={
                    <span>
                      <span className="mono">{dataFile}</span>
                      <Text span c="dimmed" size="sm">
                        {' '}
                        · {dataFormat(dataFile)}
                      </Text>
                    </span>
                  }
                  value={dataText}
                  onChange={(e) => setDataText(e.currentTarget.value)}
                  autosize
                  minRows={8}
                  maxRows={20}
                  spellCheck={false}
                  classNames={{ input: 'yaml-input' }}
                  data-testid="data-text"
                />
              )}
            </Stack>
            <Group justify="space-between" p="md" className="draft-footer">
              <Button variant="default" leftSection={<IconArrowLeft size={16} />} onClick={() => setStep(1)}>
                Back
              </Button>
              <Button size="md" loading={busy} disabled={!id || needsData} rightSection={<IconArrowRight size={18} />} onClick={() => void create()} data-testid="create-project">
                Create project
              </Button>
            </Group>
          </Stepper.Step>
        </Stepper>
      </section>
    </Page>
  );
}

function CheckState({ checking, issues }: { checking: boolean; issues: number }) {
  if (checking) return <Text size="sm" c="dimmed">Checking…</Text>;
  if (issues) {
    return (
      <Text size="sm" c="red.7" fw={500} data-testid="issue-count">
        {plural(issues, 'problem')}
      </Text>
    );
  }
  return (
    <Group gap={4} c="green.8" data-testid="yaml-ok">
      <IconCheck size={16} />
      <Text size="sm" fw={500}>
        Valid
      </Text>
    </Group>
  );
}
