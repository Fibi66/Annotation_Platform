import { Container, Stack, Text, Title } from '@mantine/core';
import { useSession } from '../session';

export function PortalPage() {
  const { user } = useSession();
  return (
    <Container size="lg">
      <Stack gap="xs">
        <Title order={2}>Welcome, {user?.name}</Title>
        <Text c="dimmed">Your projects will appear here.</Text>
      </Stack>
    </Container>
  );
}
