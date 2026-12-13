import { Badge, Group, Skeleton, Stack, Text, Title, Tooltip } from '@mantine/core';
import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { Modality, Role, TaskStatus } from '../../../shared/api';
import { modalityIcon, modalityLabel, roleIcon, roleLabel, statusColor, statusLabel } from '../labels';

export const PRODUCT_NAME = 'Markframe';
export const PRODUCT_TAGLINE = 'Config-driven annotation workspaces';
export const BRAND_BLUE = '#1c45c8';

/** The mark: two corners of a frame around a point, the thing every annotation starts from. */
export function Logo({ size = 24, color = BRAND_BLUE }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false" style={{ flex: 'none' }}>
      <g fill={color}>
        <path d="M3 0H29V6H9V24H3Z" />
        <path d="M45 48H19V42H39V24H45Z" />
        <rect x="19" y="20" width="9" height="9" />
      </g>
    </svg>
  );
}

/** The mark and the name, side by side. */
export function Wordmark({ size = 22, tagline = false }: { size?: number; tagline?: boolean }) {
  return (
    <span className="wordmark" style={{ gap: size * 0.45 }}>
      <Logo size={size} />
      <span>
        <span className="wordmark-name" style={{ fontSize: size * 0.72 }}>
          {PRODUCT_NAME}
        </span>
        {tagline && <span className="wordmark-tagline">{PRODUCT_TAGLINE}</span>}
      </span>
    </span>
  );
}

/** Content column for the list pages. */
export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={wide ? 'page page-wide' : 'page'}>{children}</div>;
}

/** Title row of a page: an optional icon tile, the title with small tags, a description, and the actions on the right. */
export function PageHeader({
  icon,
  title,
  tags,
  description,
  actions,
}: {
  icon?: ReactNode;
  title: ReactNode;
  tags?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <Group gap="md" wrap="nowrap" align="flex-start" style={{ minWidth: 0, flex: 1 }}>
        {icon}
        <Stack gap={4} style={{ minWidth: 0 }}>
          <Group gap="xs" wrap="wrap">
            <Title order={1} className="page-title">
              {title}
            </Title>
            {tags}
          </Group>
          {description && (
            <Text c="dimmed" size="md" maw={720}>
              {description}
            </Text>
          )}
        </Stack>
      </Group>
      {actions && (
        <Group gap="sm" wrap="nowrap" className="page-actions">
          {actions}
        </Group>
      )}
    </div>
  );
}

/** A square tile with the project's modality icon. */
export function ModalityTile({ modality, size = 40 }: { modality: Modality; size?: number }) {
  const Glyph = modalityIcon(modality);
  return (
    <Tooltip label={`${modalityLabel(modality)} project`}>
      <span className="modality-tile" style={{ width: size, height: size }}>
        <Glyph size={size * 0.5} stroke={1.75} />
      </span>
    </Tooltip>
  );
}

export function RoleTag({ role, testId }: { role: Role; testId?: string }) {
  const Glyph = roleIcon(role);
  return (
    <span className="tag" data-testid={testId}>
      <Glyph size={13} stroke={2} />
      {roleLabel(role)}
    </span>
  );
}

/** A status as a colored dot and its name. */
export function StatusBadge({ status, testId = 'task-status' }: { status: TaskStatus; testId?: string }) {
  return (
    <span className="status" data-status={status} data-testid={testId}>
      <span className="status-dot" style={{ background: statusColor(status) }} />
      {statusLabel(status)}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Glyph,
  tone,
  testId,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: Icon;
  /** A status color for the dot next to the label. */
  tone?: string;
  testId?: string;
}) {
  return (
    <div className="stat-card" data-testid={testId}>
      <Group gap={6} wrap="nowrap">
        {tone && <span className="status-dot" style={{ background: tone }} />}
        {Glyph && <Glyph size={14} stroke={1.75} color="var(--mute)" />}
        <Text size="sm" c="dimmed" fw={500}>
          {label}
        </Text>
      </Group>
      <div className="stat-value tnum">{value}</div>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
    </div>
  );
}

/** What to show when a list or page has nothing in it: what this place is for, and what to do next. */
export function EmptyState({
  icon: Glyph,
  title,
  children,
  actions,
  compact = false,
  testId,
}: {
  icon: Icon;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
  testId?: string;
}) {
  return (
    <div className={compact ? 'empty empty-compact' : 'empty'} data-testid={testId}>
      <span className="empty-icon">
        <Glyph size={22} stroke={1.75} />
      </span>
      <Text fw={600} size="lg" mt="sm">
        {title}
      </Text>
      {children && (
        <Text c="dimmed" size="md" maw={440} ta="center" mt={4}>
          {children}
        </Text>
      )}
      {actions && (
        <Group gap="sm" mt="lg" justify="center">
          {actions}
        </Group>
      )}
    </div>
  );
}

/** A card with a title row. */
export function Section({
  title,
  description,
  actions,
  children,
  flush = false,
  testId,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** No padding around the body, for tables. */
  flush?: boolean;
  testId?: string;
}) {
  return (
    <section className="section-card" data-testid={testId}>
      <div className="section-head">
        <div style={{ minWidth: 0 }}>
          <Text fw={600} size="md">
            {title}
          </Text>
          {description && (
            <Text size="sm" c="dimmed">
              {description}
            </Text>
          )}
        </div>
        {actions && (
          <Group gap="xs" wrap="nowrap">
            {actions}
          </Group>
        )}
      </div>
      <div className={flush ? 'section-body flush' : 'section-body'}>{children}</div>
    </section>
  );
}

export function CountBadge({ count, tone }: { count: number; tone?: 'attention' }) {
  return (
    <Badge size="sm" variant={tone ? 'filled' : 'light'} color={tone ? 'red.7' : 'gray'} className="count-badge tnum" radius="xl">
      {count}
    </Badge>
  );
}

/** Rows of grey bars while a list loads. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <Stack gap="sm" p="md">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={18} radius="sm" width={`${90 - (i % 3) * 12}%`} />
      ))}
    </Stack>
  );
}

/** Skeleton for a whole list page: header, stat cards, a table. */
export function PageSkeleton() {
  return (
    <Page>
      <Skeleton height={28} width={280} radius="sm" />
      <Skeleton height={16} width={420} radius="sm" mt="sm" />
      <div className="stat-grid" style={{ marginTop: 32 }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={92} radius="md" />
        ))}
      </div>
      <Skeleton height={320} radius="md" mt="lg" />
    </Page>
  );
}
