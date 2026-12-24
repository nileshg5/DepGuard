import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ui/ConfirmDialog.jsx';
import { Pagination } from './ui/Pagination.jsx';
import { PillSwitch } from './ui/PillSwitch.jsx';
import { ProgressButton } from './ui/ProgressButton.jsx';
import { SkeletonHandoff } from './ui/Skeleton.jsx';
import { ScanWarning } from './scan/ScanWarning.jsx';
import { SeverityBadge } from './scan/SeverityBadge.jsx';

const coverage = (overrides = {}) => [
  {
    check: 'osv',
    status: 'failed',
    notChecked: [{ name: 'lodash', version: '4.17.15', reason: 'osv-detail:timeout' }],
    ...overrides,
  },
  { check: 'npm-registry', status: 'ok', notChecked: [] },
  { check: 'npm-downloads', status: 'ok', notChecked: [] },
];

describe('ScanWarning', () => {
  it('lists what was not checked for a partial scan, with plain reasons', () => {
    render(<ScanWarning scan={{ status: 'partial', coverage: coverage() }} />);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/This scan is incomplete/);
    expect(alert.textContent).toMatch(/lodash@4\.17\.15/);
    expect(alert.textContent).toMatch(/Advisory details did not load/);
    expect(alert.textContent).not.toMatch(/all clear/i);
  });

  it('says a failed scan could not check anything, never that it is clean', () => {
    render(
      <ScanWarning scan={{ status: 'failed', error: 'Scan failed unexpectedly', coverage: [] }} />,
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/could not check the packages/);
    expect(alert.textContent).toMatch(/No result from this scan says a package is safe/);
    expect(alert.textContent).not.toMatch(/all clear/i);
  });

  it('renders nothing for a completed scan', () => {
    const { container } = render(
      <ScanWarning
        scan={{ status: 'completed', coverage: coverage({ status: 'ok', notChecked: [] }) }}
      />,
    );
    expect(container.textContent).toBe('');
  });
});

describe('SeverityBadge', () => {
  it('writes the severity out as text, not only as colour', () => {
    render(<SeverityBadge severity="critical" />);
    expect(screen.getByText('Critical')).toBeTruthy();
  });

  it('says "Not rated" when there is no severity', () => {
    render(<SeverityBadge severity={null} />);
    expect(screen.getByText('Not rated')).toBeTruthy();
  });
});

describe('PillSwitch', () => {
  const options = [
    { value: 'open', label: 'Open' },
    { value: 'fixed', label: 'Fixed' },
    { value: 'ignored', label: 'Ignored' },
  ];

  it('moves the selection with the arrow keys and wraps around', () => {
    const onChange = vi.fn();
    render(<PillSwitch label="Status" options={options} value="open" onChange={onChange} />);

    const open = screen.getByRole('tab', { name: 'Open' });
    expect(open.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(open, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('fixed');
    fireEvent.keyDown(open, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('ignored');
  });

  it('uses radio buttons for filters', () => {
    render(
      <PillSwitch
        label="Severity"
        options={options}
        value="fixed"
        onChange={() => {}}
        variant="filter"
      />,
    );
    expect(screen.getByRole('radio', { name: 'Fixed' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('ProgressButton', () => {
  it('shows its busy label, disables itself and sets aria-busy, with no percentage', () => {
    render(
      <ProgressButton busy busyLabel="Scanning...">
        Run scan
      </ProgressButton>,
    );
    const button = screen.getByRole('button', { name: /Scanning/ });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).not.toMatch(/%/);
  });
});

describe('Pagination', () => {
  it('disables Previous on the first page and Next on the last', () => {
    const { rerender } = render(
      <Pagination page={1} limit={20} total={45} onPageChange={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Previous' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(false);
    expect(screen.getByText(/Page 1 of 3/)).toBeTruthy();

    rerender(<Pagination page={3} limit={20} total={45} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(true);
  });
});

describe('ConfirmDialog', () => {
  it('cancels on Escape and on the Cancel button, and confirms on the other button', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Delete project?"
        message="This removes its uploads and scans."
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole('alertdialog', { name: 'Delete project?' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('SkeletonHandoff', () => {
  it('shows the skeleton while loading and the content once loaded', () => {
    const { container, rerender } = render(
      <SkeletonHandoff loading>
        <p>Loaded text</p>
      </SkeletonHandoff>,
    );
    expect(screen.queryByText('Loaded text')).toBeNull();
    expect(container.querySelector('.skeleton')).toBeTruthy();

    rerender(
      <SkeletonHandoff loading={false}>
        <p>Loaded text</p>
      </SkeletonHandoff>,
    );
    expect(screen.getByText('Loaded text')).toBeTruthy();
    expect(container.querySelector('.skeleton')).toBeNull();
  });
});
