import { Alert } from '@mantine/core';
import type { Role } from '../../../shared/api';
import { RoleGate } from '../project';

/** Stand-in for role pages that are built in later steps. */
export function Placeholder({ role }: { role: Role }) {
  return (
    <RoleGate role={role}>
      <Alert color="gray">This page is not built yet.</Alert>
    </RoleGate>
  );
}
