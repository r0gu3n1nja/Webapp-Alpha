import type { DataEnvelope } from '../types/models';

export const CURRENT_SCHEMA_VERSION = 1;

export const SEED_OWNER_ID = 'user-owner-indrajit';
export const SEED_FRIEND_ID = 'user-friend-demo';

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

export function createSeedData(): DataEnvelope {
  const criblTopicId = crypto.randomUUID();
  const splunkTopicId = crypto.randomUUID();
  const crowdstrikeTopicId = crypto.randomUUID();
  const sentinelOneTopicId = crypto.randomUUID();

  const criblPage1Id = crypto.randomUUID();
  const criblPage2Id = crypto.randomUUID();
  const criblPage3Id = crypto.randomUUID();
  const splunkPage1Id = crypto.randomUUID();
  const crowdstrikePage1Id = crypto.randomUUID();

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    users: [
      {
        id: SEED_OWNER_ID,
        name: 'Indrajit',
        email: 'indrajit@learninghub.local',
        role: 'owner',
      },
      {
        id: SEED_FRIEND_ID,
        name: 'Demo Friend',
        email: 'friend@learninghub.local',
        role: 'friend',
      },
    ],
    friends: [
      {
        id: SEED_FRIEND_ID,
        name: 'Demo Friend',
        email: 'friend@learninghub.local',
      },
    ],
    topics: [
      {
        id: criblTopicId,
        ownerId: SEED_OWNER_ID,
        visibility: 'friends',
        name: 'Cribl',
        description:
          'Stream architecture, worker nodes, routing pipelines, and telemetry reduction patterns.',
        color: '#14B8A6',
        icon: 'network',
        order: 0,
        createdAt: daysAgo(12),
        updatedAt: hoursAgo(3),
      },
      {
        id: splunkTopicId,
        ownerId: SEED_OWNER_ID,
        visibility: 'link',
        shareToken: 'splunk-study-guide',
        name: 'Splunk',
        description:
          'Forwarder ingestion, props/transforms parsing, index architecture, and SPL optimization.',
        color: '#D97706',
        icon: 'radar',
        order: 1,
        createdAt: daysAgo(10),
        updatedAt: hoursAgo(14),
      },
      {
        id: crowdstrikeTopicId,
        ownerId: SEED_OWNER_ID,
        visibility: 'private',
        name: 'CrowdStrike NG SIEM',
        description:
          'LogScale query language basics, parsers, connectors, and detection correlation workflows.',
        color: '#DC2626',
        icon: 'shield',
        order: 2,
        createdAt: daysAgo(7),
        updatedAt: daysAgo(1),
      },
      {
        id: sentinelOneTopicId,
        ownerId: SEED_OWNER_ID,
        visibility: 'friends',
        name: 'SentinelOne',
        description:
          'Agent architecture, Deep Visibility queries, STAR rules, and response actions.',
        color: '#7C3AED',
        icon: 'lock',
        order: 3,
        createdAt: daysAgo(5),
        updatedAt: daysAgo(2),
      },
    ],
    pages: [
      {
        id: criblPage1Id,
        ownerId: SEED_OWNER_ID,
        topicId: criblTopicId,
        visibility: 'friends',
        title: 'What is Cribl?',
        order: 0,
        contentMd: `# What is Cribl?

Cribl Stream sits between telemetry sources and analytics destinations so you can filter, enrich, mask, and route events before paying ingestion costs.

| Stage | Purpose | Example |
| --- | --- | --- |
| Source | Collect incoming data | Syslog, S3, HEC, Forwarder |
| Route & Pipeline | Filter and shape events | Drop debug logs, mask PII |
| Destination | Deliver optimized output | SIEM, data lake, object store |

> **Splunk analogy:** Think of Cribl Stream as a programmable heavy-forwarder tier that can fan out to multiple destinations and archive raw copies to object storage simultaneously.

\`\`\`yaml
id: drop_healthchecks
functions:
  - id: drop
    filter: "source.includes('/healthz') && status == 200"
\`\`\`
`,
        createdAt: daysAgo(12),
        updatedAt: hoursAgo(26),
      },
      {
        id: criblPage2Id,
        ownerId: SEED_OWNER_ID,
        topicId: criblTopicId,
        visibility: 'friends',
        title: 'Inside a Worker',
        order: 1,
        contentMd: `# Inside a Worker

A Worker Node runs one primary API process plus multiple Worker Processes pinned to available CPU cores.

> **Tip:** Reserve at least 2 vCPUs for OS overhead and the main management process when sizing Worker Groups.

| Component | Responsibility |
| --- | --- |
| Main Process | Heartbeats with Leader, deploys bundles |
| Worker Processes | Execute inputs, routes, pipelines, outputs |
| Persistent Queue | Buffers events on disk during destination outage |

\`\`\`bash
# Inspect worker process count and memory posture
ps -eo pid,ppid,cmd,%cpu,%mem --sort=-%cpu | head -n 10
\`\`\`
`,
        createdAt: daysAgo(11),
        updatedAt: hoursAgo(5),
      },
      {
        id: criblPage3Id,
        ownerId: SEED_OWNER_ID,
        topicId: criblTopicId,
        visibility: 'private',
        title: 'Deployment types',
        order: 2,
        contentMd: `# Deployment types

Compare single-instance labs, distributed self-managed clusters, and hybrid cloud setups.

| Model | Leader Hosting | Worker Hosting | Best For |
| --- | --- | --- | --- |
| Single Instance | Local | Local | Lab testing and demos |
| Distributed | Self-managed | Self-managed | Air-gapped networks |
| Hybrid | Managed cloud | Local + cloud | Gradual migration |

> **Warning:** Never place a single Leader without configuration backups in production; commit configs to a Git remote on every deploy.
`,
        createdAt: daysAgo(9),
        updatedAt: hoursAgo(3),
      },
      {
        id: splunkPage1Id,
        ownerId: SEED_OWNER_ID,
        topicId: splunkTopicId,
        visibility: 'link',
        shareToken: 'splunk-parsing-phase',
        title: 'Parsing and Line Breaking',
        order: 0,
        contentMd: `# Parsing and Line Breaking

Configure \`SHOULD_LINEMERGE\`, \`LINE_BREAKER\`, and \`TIME_PREFIX\` explicitly in \`props.conf\` to keep indexing throughput predictable.

> **Tip:** Always set \`TRUNCATE\` and \`MAX_TIMESTAMP_LOOKAHEAD\` intentionally instead of relying on defaults.
`,
        createdAt: daysAgo(10),
        updatedAt: hoursAgo(14),
      },
      {
        id: crowdstrikePage1Id,
        ownerId: SEED_OWNER_ID,
        topicId: crowdstrikeTopicId,
        visibility: 'link',
        shareToken: 'ngsiem-private-parent-test',
        title: 'LogScale Query Basics',
        order: 0,
        contentMd: `# LogScale Query Basics

Filter early using tagged fields such as \`#event_simpleName\` before running regex extractions or aggregations.
`,
        createdAt: daysAgo(7),
        updatedAt: daysAgo(1),
      },
    ],
    notes: [
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'friends',
        title: 'Worker Group sizing checklist',
        contentMd:
          'Keep CPU utilization below 70% during peak bursts.\n\n- [x] Verify ulimit file descriptors\n- [ ] Test persistent queue disk throughput',
        tags: ['cribl', 'sizing', 'ops'],
        topicId: criblTopicId,
        pageId: criblPage2Id,
        createdAt: daysAgo(4),
        updatedAt: hoursAgo(2),
      },
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'private',
        title: 'NG SIEM parser draft notes',
        contentMd:
          'Personal scratchpad comparing timestamp extraction syntax between legacy SIEM parsers and LogScale.',
        tags: ['ng-siem', 'parsers'],
        topicId: crowdstrikeTopicId,
        pageId: crowdstrikePage1Id,
        createdAt: daysAgo(3),
        updatedAt: hoursAgo(9),
      },
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'friends',
        title: 'Splunk props.conf review questions',
        contentMd:
          'Check difference between `TIME_FORMAT` strictness and `TZ` precedence when universal forwarders span regions.',
        tags: ['splunk', 'ingestion'],
        topicId: splunkTopicId,
        pageId: splunkPage1Id,
        createdAt: daysAgo(6),
        updatedAt: daysAgo(1),
      },
    ],
    snippets: [
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'friends',
        title: 'Universal Forwarder inputs.conf monitor',
        language: 'ini',
        code: `[monitor:///var/log/app/security.log]
disabled = false
index = security_events
sourcetype = app:security:json
ignoreOlderThan = 7d`,
        description: 'Baseline file monitor stanza for JSON application security logs.',
        tags: ['splunk', 'forwarder', 'config'],
        topicId: splunkTopicId,
        createdAt: daysAgo(8),
        updatedAt: hoursAgo(4),
      },
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'link',
        shareToken: 'cribl-yaml-pipeline-demo',
        title: 'Cribl pipeline: drop noisy health checks',
        language: 'yaml',
        code: `id: filter_noisy_healthchecks
conf:
  output: default
  functions:
    - id: drop
      filter: "http_path == '/healthz' && status_code == 200"
      disabled: false`,
        description: 'Sample pipeline configuration to suppress 200 OK health probe noise.',
        tags: ['cribl', 'pipeline', 'yaml'],
        topicId: criblTopicId,
        createdAt: daysAgo(5),
        updatedAt: hoursAgo(11),
      },
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'private',
        title: 'Top noisy sourcetypes by daily GB',
        language: 'spl',
        code: `index=_internal source=*license_usage.log type=Usage
| stats sum(b) as bytes by st
| eval gb = round(bytes / 1024 / 1024 / 1024, 2)
| sort - gb
| head 15`,
        description: 'Quick license volume check grouped by sourcetype.',
        tags: ['splunk', 'spl', 'licensing'],
        topicId: splunkTopicId,
        createdAt: daysAgo(2),
        updatedAt: hoursAgo(19),
      },
    ],
    whiteboards: [
      {
        id: crypto.randomUUID(),
        ownerId: SEED_OWNER_ID,
        visibility: 'friends',
        title: 'Telemetry routing topology',
        scene: {
          elements: [],
          appState: { viewBackgroundColor: '#FFFFFF' },
        },
        topicId: criblTopicId,
        pageId: criblPage1Id,
        createdAt: daysAgo(4),
        updatedAt: hoursAgo(7),
      },
    ],
    progress: [
      {
        userId: SEED_OWNER_ID,
        pageId: criblPage1Id,
        completedAt: daysAgo(5),
      },
    ],
  };
}
