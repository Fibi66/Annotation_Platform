import { Alert, Avatar, Badge, Card, Center, Code, Container, Group, Loader, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useNavigate } from 'react-router';
import { formatFileIssue } from '../../../shared/api';
import { initials } from '../components/Shell';
import { useSession } from '../session';
import { roleColor, roleLabel } from '../labels';

/** Pick a user to act as. There are no passwords in this demo. */
export function LoginPage() {
  const { users, failures, loading, signIn } = useSession();
  const navigate = useNavigate();

  const pick = async (id: string) => {
    try {
      await signIn(id);
      navigate('/');
    } catch (err) {
      notifications.show({ color: 'red', title: 'Could not sign in', message: String((err as Error).message) });
    }
  };

  if (loading) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  }

  return (
    <Container size="md" py="xl">
      <Stack gap="lg">
        <div>
          <Title order={1}>Annotation Platform Builder</Title>
          <Text c="dimmed">Pick a user to continue. There are no passwords in this demo.</Text>
        </div>

        {failures.length > 0 && (
          <Alert color="red" title="Some projects were not loaded" data-testid="load-failures">
            <Stack gap={4}>
              {failures.flatMap((f) =>
                f.issues.map((issue, i) => (
                  <Code key={`${f.projectId}-${i}`} block>
                    {formatFileIssue(issue)}
                  </Code>
                )),
              )}
              <Text size="sm">Fix the file and restart the server. The other projects work as usual.</Text>
            </Stack>
          </Alert>
        )}

        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
          {users.map((user) => (
            <UnstyledButton key={user.id} onClick={() => void pick(user.id)} data-testid={`login-${user.id}`}>
              <Card withBorder padding="md" className="hover-card">
                <Group wrap="nowrap" align="flex-start">
                  <Avatar color="indigo" radius="xl">
                    {initials(user.name)}
                  </Avatar>
                  <Stack gap={6}>
                    <div>
                      <Text fw={600}>{user.name}</Text>
                      <Text size="xs" c="dimmed">
                        {user.id}
                      </Text>
                    </div>
                    {user.memberships.length === 0 ? (
                      <Text size="xs" c="dimmed">
                        Not in any project
                      </Text>
                    ) : (
                      <Group gap={4}>
                        {user.memberships.map((m) => (
                          <Badge key={m.projectId} size="sm" variant="light" color={roleColor(m.role)}>
                            {roleLabel(m.role)} · {m.projectName}
                          </Badge>
                        ))}
                      </Group>
                    )}
                  </Stack>
                </Group>
              </Card>
            </UnstyledButton>
          ))}
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
