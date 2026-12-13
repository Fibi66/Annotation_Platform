import { Button } from '@mantine/core';
import { IconMapPin } from '@tabler/icons-react';
import { Link } from 'react-router';
import { EmptyState, Page } from '../components/ui';

export function NotFoundPage({ message }: { message?: string }) {
  return (
    <Page>
      <EmptyState
        icon={IconMapPin}
        title="Page not found"
        actions={
          <Button component={Link} to="/">
            Back to home
          </Button>
        }
        testId="not-found"
      >
        {message ?? 'There is nothing at this address. It may have moved, or the link is incomplete.'}
      </EmptyState>
    </Page>
  );
}
