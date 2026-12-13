import { Alert, Badge, Button, Card, Code, Grid, Group, List, Loader, ScrollArea, Stack, Text } from '@mantine/core';
import type { DefinitionResponse } from '../../../../shared/api';
import { useApi } from '../../api';
import { CodeBlock } from '../../objects/TextObject';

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
export function DefinitionTab({ projectId }: { projectId: string }) {
  const { data, error, loading } = useApi<DefinitionResponse>(`/api/projects/${projectId}/admin/definition`);
  if (loading && !data) return <Loader />;
  if (error) return <Alert color="red">{error.message}</Alert>;
  if (!data) return null;
  const schemaText = `${JSON.stringify(data.jsonSchema, null, 2)}\n`;

  return (
    <Grid gap="lg">
      <Grid.Col span={{ base: 12, md: 7 }}>
        <Card withBorder padding="md" data-testid="definition-yaml">
          <Group justify="space-between" mb="xs" gap="xs">
            <Text size="sm" ff="monospace" c="dimmed">
              {data.file}
            </Text>
            <Badge variant="light" color="gray" data-testid="definition-version">
              Version {data.version}
            </Badge>
          </Group>
          <CodeBlock code={data.yaml} language="yaml" />
          <Text size="xs" c="dimmed" mt="xs">
            The version is a hash of the objects, controls and review checklist. Every task keeps the version it was created
            under, so those parts cannot change once tasks exist. The name, description, instructions and members can.
          </Text>
        </Card>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 5 }}>
        <Card withBorder padding="md">
          <Stack gap="sm">
            <Text fw={600}>Output format</Text>
            <Text size="sm" c="dimmed">
              Made from the controls above. The server checks every submission against it and refuses answers that do not fit. The
              JSON Schema describes it for people and other tools.
            </Text>
            <Button
              variant="light"
              onClick={() => download(schemaText, `${projectId}.schema.json`, 'application/schema+json')}
              data-testid="download-schema"
            >
              Download JSON Schema
            </Button>
            <Text size="sm" fw={500} mt="xs">
              Also checked, but not expressible in JSON Schema
            </Text>
            <List size="sm" spacing={4} data-testid="schema-rules">
              {data.rules.map((rule) => (
                <List.Item key={rule}>
                  <Rule rule={rule} />
                </List.Item>
              ))}
            </List>
            <Text size="sm" fw={500} mt="xs">
              JSON Schema
            </Text>
            <ScrollArea.Autosize mah={420} type="auto">
              <CodeBlock code={schemaText} language="json" />
            </ScrollArea.Autosize>
          </Stack>
        </Card>
      </Grid.Col>
    </Grid>
  );
}
