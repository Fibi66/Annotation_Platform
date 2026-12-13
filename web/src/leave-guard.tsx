import { Button, Group, Modal, Text } from '@mantine/core';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';

interface LeaveGuard {
  register: (isDirty: () => boolean) => () => void;
  confirmLeave: () => Promise<boolean>;
}

const LeaveGuardContext = createContext<LeaveGuard | null>(null);

/**
 * Asks before leaving a page with edits that are not submitted: on links, on
 * switching user or signing out, and on closing or reloading the tab. One guard
 * serves the whole app because the router allows a single blocker at a time.
 */
export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const checks = useRef(new Set<() => boolean>());
  const [asking, setAsking] = useState<((leave: boolean) => void) | null>(null);
  const isDirty = useCallback(() => [...checks.current].some((check) => check()), []);

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && isDirty(),
    [isDirty],
  );
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isDirty()) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const register = useCallback((check: () => boolean) => {
    checks.current.add(check);
    return () => {
      checks.current.delete(check);
    };
  }, []);

  const confirmLeave = useCallback(
    () => (isDirty() ? new Promise<boolean>((resolve) => setAsking(() => resolve)) : Promise.resolve(true)),
    [isDirty],
  );

  const stay = () => {
    if (blocker.state === 'blocked') blocker.reset();
    asking?.(false);
    setAsking(null);
  };
  const leave = () => {
    // The page is being left on purpose: stop guarding it.
    checks.current.clear();
    if (blocker.state === 'blocked') blocker.proceed();
    asking?.(true);
    setAsking(null);
  };

  return (
    <LeaveGuardContext.Provider value={{ register, confirmLeave }}>
      {children}
      <Modal opened={blocker.state === 'blocked' || asking !== null} onClose={stay} title="Leave this task?" centered>
        <Text size="sm">Your changes on this page are not submitted. If you leave now, they are lost.</Text>
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={stay} data-autofocus>
            Stay
          </Button>
          <Button color="red" onClick={leave} data-testid="leave-anyway">
            Leave
          </Button>
        </Group>
      </Modal>
    </LeaveGuardContext.Provider>
  );
}

/** Guard the current page while `dirty` is true. Call `release()` right before leaving on purpose. */
export function useLeaveGuard(dirty: boolean): { release: () => void } {
  const guard = useContext(LeaveGuardContext);
  const state = useRef({ dirty, released: false });
  useEffect(() => {
    state.current.dirty = dirty;
  }, [dirty]);
  useEffect(() => guard?.register(() => state.current.dirty && !state.current.released), [guard]);
  const release = useCallback(() => {
    state.current.released = true;
  }, []);
  return { release };
}

/** For leaving without a link (switching user, signing out): resolves false if the user chose to stay. */
export function useConfirmLeave(): () => Promise<boolean> {
  const guard = useContext(LeaveGuardContext);
  return guard?.confirmLeave ?? (() => Promise.resolve(true));
}
