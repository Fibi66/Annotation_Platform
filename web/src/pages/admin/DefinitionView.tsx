import { Alert, Button, Code, ScrollArea, Stack, Text, Tooltip } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import type { DefinitionResponse } from '../../../../shared/api';
import { useApi } from '../../api';
import { Section, SkeletonRows } from '../../components/ui';
import { CodeBlock } from '../../objects/TextObject';
import { useProject } from '../../project';

/** Save text as a file from the browser. */
function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** "regions[].comment: must contain more than spaces", with the place in code type. */
function Rule({ rule }: { rule: string }) {
  const at = rule.indexOf(': ');
  if (at < 0) return <>{rule}</>;
  return (
    <>
      <Code>{rule.slice(0, at)}</Code> {rule.slice(at + 2)}
    </>
  );
}

/**
 * How this project was made: project.yaml as written, its definition version,
 * and the output format the controls make, as JSON Schema plus the rules
 * JSON Schema cannot express.
 */
export function DefinitionView() {
  const { project } = useProject();
  const { data, error } = useApi<DefinitionResponse>(`/api/projects/${project.id}/admin/definition`);
  if (error) {
    return (
      <Alert color="red" variant="light">
        {error.message}
      </Alert>
    );
  }
  if (!data) return <SkeletonRows rows={8} />;
  const schemaText = `${JSON.stringify(data.jsonSchema, null, 2)}\n`;

  return (
    <div className="split split-wide">
      <Section
        title={<span className="mono">{data.file}</span>}
        actions={
          <Tooltip label="Hash of the objects, controls and checklist. They cannot change once tasks exist." multiline w={240}>
            <span className="tag mono" data-testid="definition-version">
              v {data.version}
            </span>
          </Tooltip>
        }
        flush
        testId="definition-yaml"
      >
        <div className="code-panel">
          <CodeBlock code={data.yaml} language="yaml" />
        </div>
      </Section>

      <Section
        title="Output format"
        actions={
          <Button
            size="compact-sm"
            variant="default"
            leftSection={<IconDownload size={14} />}
            onClick={() => download(schemaText, `${project.id}.schema.json`, 'application/schema+json')}
            data-testid="download-schema"
          >
            JSON Schema
          </Button>
        }
      >
        <Stack gap="md">
          <div>
            <Text size="sm" fw={600} mb={6}>
              Also checked on submit
            </Text>
            <ul className="rule-list" data-testid="schema-rules">
              {data.rules.map((rule) => (
                <li key={rule}>
                  <Rule rule={rule} />
                </li>
              ))}
            </ul>
          </div>
          <ScrollArea.Autosize mah={460} type="auto">
            <CodeBlock code={schemaText} language="json" />
          </ScrollArea.Autosize>
        </Stack>
      </Section>
    </div>
  );
}
