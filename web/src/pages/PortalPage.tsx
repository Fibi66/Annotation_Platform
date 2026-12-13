import { Alert, Badge, Card, Container, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router';
import type { PortalResponse } from '../../../shared/api';
import { useApi } from '../api';
import { modalityColor, modalityLabel, roleColor, roleLabel, rolePath } from '../labels';

/** The unified portal: every project I am in, my role there, and what is waiting for me. */
export function PortalPage() {
  const { data, error, loading } = useApi<PortalResponse>('/api/portal');

  return (
    <Container size="lg">
      <Stack gap="lg">
        <div>
          <Title order={2}>My projects</Title>
          <Text c="dimmed">Each card opens the page for your role in that project.</Text>
        </div>
        {loading && !data && <Loader />}
        {error && <Alert color="red">{error.message}</Alert>}
        {data && data.projects.length === 0 && <Alert color="gray">You are not a member of any project yet.</Alert>}
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {data?.projects.map((p) => (
            <Card
              key={p.id}
              component={Link}
              to={rolePath(p.id, p.role)}
              withBorder
              padding="lg"
              className="hover-card"
              data-testid={`project-${p.id}`}
            >
              <Stack gap="sm">
                <Group justify="space-between" align="flex-start" wrap="nowrap">
                  <Text fw={700} size="lg">
                    {p.name}
                  </Text>
                  <Badge color={modalityColor(p.modality)} variant="light">
                    {modalityLabel(p.modality)}
                  </Badge>
                </Group>
                {p.description && (
                  <Text size="sm" c="dimmed">
                    {p.description}
                  </Text>
                )}
                <Group gap="xs">
                  <Badge color={roleColor(p.role)}>{roleLabel(p.role)}</Badge>
                </Group>
              </Stack>
            </Card>
          ))}
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
