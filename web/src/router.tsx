import { Center, Loader, Stack } from '@mantine/core';
import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router';
import { Shell } from './components/Shell';
import { Logo } from './components/ui';
import { LeaveGuardProvider } from './leave-guard';
import { AdminPage } from './pages/admin/AdminPage';
import { AdminTaskPage } from './pages/admin/AdminTaskPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ReviewListPage } from './pages/review/ReviewListPage';
import { ReviewTaskPage } from './pages/review/ReviewTaskPage';
import { WorkListPage } from './pages/work/WorkListPage';
import { WorkTaskPage } from './pages/work/WorkTaskPage';
import { ProjectLayout } from './project';
import { SessionProvider, useSession } from './session';

function Root() {
  return (
    <SessionProvider>
      <LeaveGuardProvider>
        <Outlet />
      </LeaveGuardProvider>
    </SessionProvider>
  );
}

function Starting() {
  return (
    <Center h="100vh">
      <Stack align="center" gap="md">
        <Logo size={32} />
        <Loader size="sm" color="gray" />
      </Stack>
    </Center>
  );
}

/** Where to go after signing in: the page that sent the user here, or home. */
export interface SignInState {
  from?: string;
  signedOut?: boolean;
}

/**
 * Pages behind sign-in. Anyone signed out goes to /login and, unless they signed out on purpose,
 * comes back to the same page after.
 */
function SignedIn() {
  const { user, loading, signedOut } = useSession();
  const location = useLocation();
  if (loading) return <Starting />;
  if (!user) {
    const from = location.pathname + location.search;
    const state: SignInState = signedOut ? { signedOut } : { from: from === '/' ? undefined : from };
    return <Navigate to="/login" replace state={state} />;
  }
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

/** The sign-in page is only for people who are signed out. */
function SignedOut() {
  const { user, loading } = useSession();
  const location = useLocation();
  if (loading) return <Starting />;
  if (user) return <Navigate to={(location.state as SignInState | null)?.from ?? '/'} replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { element: <SignedOut />, children: [{ path: '/login', element: <LoginPage /> }] },
      {
        element: <SignedIn />,
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/new', element: <NewProjectPage /> },
          {
            path: '/p/:pid',
            element: <ProjectLayout />,
            children: [
              { path: 'admin', element: <AdminPage /> },
              { path: 'admin/tasks/:tid', element: <AdminTaskPage /> },
              { path: 'work', element: <WorkListPage /> },
              { path: 'work/tasks/:tid', element: <WorkTaskPage /> },
              { path: 'review', element: <ReviewListPage /> },
              { path: 'review/tasks/:tid', element: <ReviewTaskPage /> },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
