import { Button, Container, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router';

export function NotFoundPage({ message }: { message?: string }) {
  return (
    <Container size="sm" py="xl">
      <Stack align="flex-start">
        <Title order={2}>Page not found</Title>
        <Text c="dimmed">{message ?? 'There is nothing at this address.'}</Text>
        <Button component={Link} to="/" variant="light">
          Back to my projects
        </Button>
      </Stack>
    </Container>
  );
}
