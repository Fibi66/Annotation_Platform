import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Checkbox,
  Menu,
  Modal,
  MantineProvider,
  NavLink,
  Paper,
  PasswordInput,
  Popover,
  SegmentedControl,
  Select,
  Table,
  Textarea,
  TextInput,
  Tooltip,
  createTheme,
  type MantineColorsTuple,
} from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { RouterProvider } from 'react-router';
import { router } from './router';

/** Near-black ink on white: the primary color is ink, gray carries everything else. */
const ink: MantineColorsTuple = ['#f5f5f5', '#ebebeb', '#d4d4d4', '#a1a1a1', '#888888', '#666666', '#4d4d4d', '#333333', '#171717', '#0a0a0a'];
const sans = "'Inter Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const theme = createTheme({
  colors: { ink },
  primaryColor: 'ink',
  primaryShade: 8,
  black: '#171717',
  fontFamily: sans,
  fontFamilyMonospace: "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace",
  headings: {
    fontFamily: sans,
    fontWeight: '600',
    sizes: {
      h1: { fontSize: '1.75rem', lineHeight: '2.25rem' },
      h2: { fontSize: '1.375rem', lineHeight: '1.875rem' },
      h3: { fontSize: '1.0625rem', lineHeight: '1.5rem' },
      h4: { fontSize: '0.9375rem', lineHeight: '1.375rem' },
    },
  },
  fontSizes: { xs: '0.75rem', sm: '0.8125rem', md: '0.875rem', lg: '1rem', xl: '1.25rem' },
  radius: { xs: '4px', sm: '6px', md: '8px', lg: '12px', xl: '16px' },
  defaultRadius: 'sm',
  shadows: {
    xs: '0 1px 1px rgba(0, 0, 0, 0.02), 0 2px 2px rgba(0, 0, 0, 0.04)',
    sm: '0 1px 2px rgba(0, 0, 0, 0.04), 0 2px 4px rgba(0, 0, 0, 0.04)',
    md: '0 2px 2px rgba(0, 0, 0, 0.04), 0 8px 16px -4px rgba(0, 0, 0, 0.06)',
    lg: '0 1px 1px rgba(0, 0, 0, 0.02), 0 8px 16px -4px rgba(0, 0, 0, 0.06), 0 24px 32px -8px rgba(0, 0, 0, 0.08)',
    xl: '0 1px 1px rgba(0, 0, 0, 0.02), 0 12px 24px -6px rgba(0, 0, 0, 0.08), 0 32px 48px -12px rgba(0, 0, 0, 0.12)',
  },
  cursorType: 'pointer',
  components: {
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle', color: 'gray' } }),
    Alert: Alert.extend({ defaultProps: { radius: 'md' } }),
    Anchor: Anchor.extend({ defaultProps: { c: 'blue.7' } }),
    Badge: Badge.extend({ defaultProps: { radius: 'sm', variant: 'light' } }),
    Button: Button.extend({ defaultProps: { radius: 'sm' } }),
    Card: Card.extend({ defaultProps: { radius: 'md', withBorder: true, padding: 'lg' } }),
    Checkbox: Checkbox.extend({ defaultProps: { radius: 'xs' } }),
    Menu: Menu.extend({ defaultProps: { radius: 'md', shadow: 'lg' } }),
    Modal: Modal.extend({ defaultProps: { radius: 'lg', shadow: 'xl' } }),
    NavLink: NavLink.extend({ defaultProps: { color: 'ink' } }),
    Paper: Paper.extend({ defaultProps: { radius: 'md' } }),
    PasswordInput: PasswordInput.extend({ defaultProps: { radius: 'sm' } }),
    Popover: Popover.extend({ defaultProps: { radius: 'md', shadow: 'lg' } }),
    SegmentedControl: SegmentedControl.extend({ defaultProps: { radius: 'sm' } }),
    Select: Select.extend({ defaultProps: { radius: 'sm', comboboxProps: { radius: 'md', shadow: 'lg' } } }),
    Table: Table.extend({ defaultProps: { verticalSpacing: 'sm', horizontalSpacing: 'md' } }),
    Textarea: Textarea.extend({ defaultProps: { radius: 'sm' } }),
    TextInput: TextInput.extend({ defaultProps: { radius: 'sm' } }),
    Tooltip: Tooltip.extend({ defaultProps: { color: 'ink.8', radius: 'sm', fz: 'xs', openDelay: 250, withArrow: false } }),
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <Notifications position="bottom-right" limit={3} />
      <RouterProvider router={router} />
    </MantineProvider>
  </StrictMode>,
);
