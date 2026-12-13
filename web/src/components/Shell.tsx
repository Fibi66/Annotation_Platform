import { AppShell, Avatar, Group, Menu, Text, UnstyledButton } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useConfirmLeave } from '../leave-guard';
import { useSession } from '../session';

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Page frame: product name on the left, the current user and "switch user" on the right. */
export function Shell({ children }: { children: ReactNode }) {
  const { user, users, signIn, signOut } = useSession();
  const navigate = useNavigate();
  const confirmLeave = useConfirmLeave();

  const switchTo = async (id: string) => {
    if (id === user?.id || !(await confirmLeave())) return;
    await signIn(id);
    navigate('/');
  };

  const leave = async () => {
    if (!(await confirmLeave())) return;
    await signOut();
    navigate('/login');
  };

  return (
    <AppShell header={{ height: 56 }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Text component={Link} to="/" fw={700} size="lg" c="indigo.8" style={{ textDecoration: 'none' }}>
            Annotation Platform Builder
          </Text>
          <Menu position="bottom-end" width={240} shadow="md">
            <Menu.Target>
              <UnstyledButton data-testid="user-menu" aria-label="Switch user">
                <Group gap="xs">
                  <Avatar size="sm" color="indigo" radius="xl">
                    {initials(user?.name ?? '')}
                  </Avatar>
                  <div>
                    <Text size="sm" fw={600} lh={1.1}>
                      {user?.name}
                    </Text>
                    <Text size="xs" c="dimmed" lh={1.1}>
                      Switch user
                    </Text>
                  </div>
                </Group>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Switch user</Menu.Label>
              {users.map((u) => (
                <Menu.Item
                  key={u.id}
                  onClick={() => void switchTo(u.id)}
                  leftSection={
                    <Avatar size="xs" radius="xl" color={u.id === user?.id ? 'indigo' : 'gray'}>
                      {initials(u.name)}
                    </Avatar>
                  }
                  fw={u.id === user?.id ? 700 : undefined}
                >
                  {u.name}
                </Menu.Item>
              ))}
              <Menu.Divider />
              <Menu.Item onClick={() => void leave()}>
                Sign out
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </AppShell.Header>
      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  );
}
