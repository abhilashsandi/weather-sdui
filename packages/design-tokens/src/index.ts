/**
 * Token names. Screen JSON may only use these names, never pixels or colours; each platform
 * gives them values (tokens.css on the web).
 */
export const SPACE = ['sm', 'md', 'lg'] as const;
export const TONE = ['default', 'muted', 'success', 'warning', 'danger', 'info'] as const;
export const EMPHASIS = ['primary', 'secondary'] as const;

export type Space = (typeof SPACE)[number];
export type Tone = (typeof TONE)[number];
export type Emphasis = (typeof EMPHASIS)[number];

export * from './values.js';
