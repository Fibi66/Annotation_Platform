import { Center, Loader } from '@mantine/core';
import { Navigate, Outlet, createBrowserRouter } from 'react-router';
import { Shell } from './components/Shell';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PortalPage } from './pages/PortalPage';
import { SessionProvider, useSession } from './session';

function Root() {
  return (
    <SessionProvider>
      <Outlet />
    </SessionProvider>
  );
}

/** Pages behind sign-in. The header with the user switcher is part of the shell. */
function SignedIn() {
  const { user, loading } = useSession();
  if (loading) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <SignedIn />,
        children: [
          { path: '/', element: <PortalPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
