import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatEvent } from './api.ts';
import { eventsToMarkdown, exportFileName } from './exportmd.ts';

const base = { title: 'Fix login redirect', cwd: '/Users/alice/app', incognito: false };

const ev = <E extends Omit<ChatEvent, 'id' | 'at'>>(e: E & { id?: string; at?: number }): ChatEvent =>
  ({ id: e.id ?? Math.random().toString(36).slice(2), at: e.at ?? 1000, ...e }) as ChatEvent;

test('exportFileName turns task titles into clean .md slugs', () => {
  assert.equal(exportFileName('Fix login redirect'), 'fix-login-redirect.md');
  assert.equal(exportFileName('  Über: API / v2!  '), 'uber-api-v2.md');
  assert.equal(exportFileName('...'), 'task.md');
});

test('includes title, folder, messages and coalesces agent replies across tool noise', () => {
  const events: ChatEvent[] = [
    ev({ kind: 'user', by: 'person', mode: 'continue', text: 'Why does login loop?' }),
    ev({ kind: 'assistant', text: 'Let me check the auth handler.' }),
    ev({ kind: 'tool', name: 'Read', summary: 'src/auth.ts', input: '{}', result: 'ok' }),
    ev({ kind: 'tool', name: 'TodoWrite', summary: 'plan', input: '{}' }),
    ev({ kind: 'command', label: 'Run tests', command: 'npm test', exitCode: 0, output: 'pass' }),
    ev({ kind: 'status', text: 'Thinking…' }),
    ev({ kind: 'orchestrator', action: 'continue', text: 'Internal note' }),
    ev({ kind: 'user', by: 'orchestrator', mode: 'continue', text: 'Go on' }),
    ev({ kind: 'user', by: 'system', mode: 'continue', text: 'Setup with Claude' }),
    ev({ kind: 'compact', before: 100000, trigger: 'auto', summary: 'Compacted' }),
    ev({ kind: 'activity', act: 'rename', text: 'Renamed' }),
    ev({ kind: 'slash', name: '/status', text: 'ok' }),
    ev({ kind: 'assistant', text: 'The cookie domain did not match.' }),
  ];

  const md = eventsToMarkdown(base, events);
  assert.equal(
    md,
    [
      '# Fix login redirect',
      '',
      'Folder: `/Users/alice/app`',
      '',
      '## You',
      '',
      'Why does login loop?',
      '',
      '## Agent',
      '',
      'Let me check the auth handler.',
      '',
      'The cookie domain did not match.',
      '',
    ].join('\n'),
  );
});

test('leaves out hidden (rewound, cancelled, replaced) events and incognito folder', () => {
  const events: ChatEvent[] = [
    ev({ kind: 'user', by: 'person', mode: 'continue', text: 'First prompt' }),
    ev({ kind: 'assistant', text: 'First reply' }),
    ev({ kind: 'user', by: 'person', mode: 'continue', text: 'Wrong turn', hidden: 'rewound' }),
    ev({ kind: 'assistant', text: 'Rewound reply', hidden: 'rewound' }),
    ev({ kind: 'user', by: 'person', mode: 'continue', text: 'Cancelled queued', hidden: 'cancelled' }),
    ev({ kind: 'ask', question: 'Old card', options: [{ label: 'Yes' }], links: [], commands: [], hidden: 'replaced' }),
  ];

  const md = eventsToMarkdown({ title: 'Secret task', cwd: '/tmp/box', incognito: true }, events);
  assert.ok(md.startsWith('# Secret task\n\n## You\n'));
  assert.ok(!md.includes('Folder:'));
  assert.ok(!md.includes('Wrong turn'));
  assert.ok(!md.includes('Rewound reply'));
  assert.ok(!md.includes('Cancelled queued'));
  assert.ok(!md.includes('Old card'));
});

test('renders ask cards with picked option and note without duplicating the pick message', () => {
  const events: ChatEvent[] = [
    ev({ kind: 'user', by: 'person', mode: 'continue', text: 'Pick a database' }),
    ev({
      id: 'ask1',
      kind: 'ask',
      question: 'Which database should we use?',
      options: [
        { label: 'PostgreSQL', reply: 'Use PostgreSQL', description: 'Best for relational data' },
        { label: 'SQLite', reply: 'Use SQLite' },
        { label: 'Remind me tomorrow', kind: 'remind', at: 'tomorrow' },
      ],
      links: [],
      commands: [],
      answered: true,
    }),
    ev({
      id: 'pick1',
      kind: 'user',
      by: 'person',
      mode: 'continue',
      text: 'Use PostgreSQL\n\nKeep migrations simple.',
    }),
    ev({ kind: 'assistant', text: 'PostgreSQL it is.' }),
  ];

  const md = eventsToMarkdown(base, events);
  assert.ok(md.includes('## Question\n\nWhich database should we use?\n\n- [x] **PostgreSQL** — Best for relational data\n- [ ] SQLite\n\n> Keep migrations simple.'));
  assert.ok(!md.includes('Use PostgreSQL'));
  assert.ok(!md.includes('Remind me tomorrow'));
  assert.equal(md.match(/Keep migrations simple\./g)?.length, 1);
});

test('keeps written answers to ask cards below the card', () => {
  const events: ChatEvent[] = [
    ev({
      id: 'ask1',
      kind: 'ask',
      question: 'What API key name should I use?',
      options: [],
      input: { placeholder: 'Env var' },
      links: [],
      commands: [],
      answered: true,
    }),
    ev({
      id: 'ans1',
      kind: 'user',
      by: 'person',
      mode: 'continue',
      text: 'MY_SERVICE_TOKEN',
    }),
  ];

  const md = eventsToMarkdown(base, events);
  assert.ok(md.includes('## Question\n\nWhat API key name should I use?\n\n## You\n\nMY_SERVICE_TOKEN'));
});

test('renders done summaries, picked next steps, todos, and skips duplicate step reply', () => {
  const events: ChatEvent[] = [
    ev({ kind: 'user', by: 'person', mode: 'continue', text: 'Fix the tests' }),
    ev({
      id: 'done1',
      kind: 'done',
      summary: 'Fixed the flaky auth test and updated snapshots.',
      links: [],
      todos: [
        { text: 'Check staging', done: true },
        { text: 'Notify team', done: false },
      ],
      nextSteps: [
        { label: 'Open PR', kind: 'here', reply: 'Open a pull request' },
        { label: 'Run benchmarks', kind: 'new', prompt: 'Run benchmarks' },
      ],
      chosen: 0,
    }),
    ev({
      id: 'step1',
      kind: 'user',
      by: 'person',
      mode: 'continue',
      text: 'Open a pull request\n\nTarget main branch.',
    }),
    ev({ kind: 'assistant', text: 'Opened PR #42.' }),
  ];

  const md = eventsToMarkdown(base, events);
  assert.ok(md.includes('## Done\n\nFixed the flaky auth test and updated snapshots.\n\n- [x] Check staging\n- [ ] Notify team\n\n**Picked:** Open PR\n\n> Target main branch.'));
  assert.ok(!md.includes('Open a pull request'));
  assert.ok(md.includes('## Agent\n\nOpened PR #42.'));
});

test('handles attachments, quotes, citations, stacks, errors, and multiplayer author names', () => {
  const events: ChatEvent[] = [
    ev({
      kind: 'user',
      by: 'person',
      person: 'u1',
      mode: 'continue',
      text: '[Replying to the agent\'s message]\n> Old excerpt\n\nCheck this screenshot\n\nAttached files (open them with the Read tool):\n- /tmp/shot.png (image #1)',
    }),
    ev({
      kind: 'assistant',
      text: '[On: Auth check]\n[Replying to Alice\'s message]\n> Check this screenshot\n\nLooks like a CORS error.',
    }),
    ev({
      kind: 'stack',
      title: 'Release checks',
      cards: [
        { id: 'c1', question: 'Deploy to eu-west?', links: [], options: [{ label: 'Yes' }, { label: 'No' }], rev: 1, state: 'decided', decision: { option: 0, label: 'Yes', reply: 'Yes', at: 1 } },
        { id: 'c2', question: 'Withdrawn card', links: [], options: [{ label: 'Ok' }], rev: 1, state: 'withdrawn' },
      ],
    }),
    ev({ kind: 'error', text: 'Connection timed out' }),
  ];

  const md = eventsToMarkdown(base, events, { personName: (id) => (id === 'u1' ? 'Alice' : id) });
  assert.ok(md.includes('## Alice\n\n> Old excerpt\n\nCheck this screenshot\n\nAttached: `/tmp/shot.png`'));
  assert.ok(!md.includes('open them with the Read tool'));
  assert.ok(md.includes('## Agent\n\n*On: Auth check*\n\n> Check this screenshot\n\nLooks like a CORS error.'));
  assert.ok(md.includes('## Release checks\n\n- Deploy to eu-west? — **Yes**'));
  assert.ok(!md.includes('Withdrawn card'));
  assert.ok(md.includes('> **Error:** Connection timed out'));
});
