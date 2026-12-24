import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('test environment', () => {
  it('renders into jsdom and finds the element by role', () => {
    render(<button type="button">Ping</button>);
    expect(screen.getByRole('button', { name: 'Ping' })).toBeTruthy();
  });
});
