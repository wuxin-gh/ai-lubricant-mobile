/**
 * 创建任务的可提交状态与纯函数（对齐 Web ``canonical-create-task-dialog.tsx`` 的
 * ``submit()`` 与它抽出的纯函数）。
 *
 * 这里刻意**不依赖 React**：三档环境语义（isolated 走任务级安装 / shared、system
 * 走环境激活子集）、资源绑定归并、MCP grants 合成、子 Key 收窄参数，全是手机端最
 * 容易做错的地方，抽成纯函数才能在没有渲染成本的情况下逐个锁死。
 *
 * 服务端契约见 ``user_platform/routes_task.py`` 的 ``CreateTaskReq`` 与
 * ``user_platform/task_service.py`` 的 ``create_task`` / ``_build_session``。
 */
export type EnvTier = 'isolated' | 'shared' | 'system';
export type TaskIntent = 'analysis' | 'fix';
export type IssueTaskType = 'requirement' | 'bug';
/** 可用编辑器单选：current=只允许当前客户端；specified=多选；all=继承父级。 */
export type EditorScopeMode = 'current' | 'all' | 'specified';

/** 与 Web ``resolveTaskIntent`` 逐字一致：四种组合映射到既有 task_role/sub_type。 */
export interface TaskIntentMapping {
  taskType: 'develop' | 'design';
  taskRole: 'design' | 'diagnose' | 'develop' | 'fix';
  subType: 'generate_design' | 'diagnose_bug' | 'execute_task' | 'fix_bug';
}

/**
 * 把界面上的「分析 / 修复」意图映射到后端既有的 task_role / sub_type 语义。
 * 不新增后端枚举值：四种组合与 ``project_service._ASSIGN_PLANS`` 完全一致。
 */
export function resolveTaskIntent(
  intent: TaskIntent,
  issueType?: IssueTaskType,
): TaskIntentMapping {
  if (intent === 'analysis') {
    return issueType === 'bug'
      ? { taskType: 'develop', taskRole: 'diagnose', subType: 'diagnose_bug' }
      : { taskType: 'design', taskRole: 'design', subType: 'generate_design' };
  }
  return issueType === 'bug'
    ? { taskType: 'develop', taskRole: 'fix', subType: 'fix_bug' }
    : { taskType: 'develop', taskRole: 'develop', subType: 'execute_task' };
}

/** 环境资源清单里的一条（仅供展示 + active_* 计算；任务不携带绑定）。 */
export interface ConfigEntry {
  id?: string;
  name?: string;
  display_name?: string;
  description?: string;
  __badge?: string;
}

/** 展示用的资源卡片条目（比 ConfigEntry 多来源标记）。 */
export interface ResourceItem extends ConfigEntry {
  __source?: string;
}

/** {@link buildEnvironmentEntries} 需要的最小草稿切片（只读这几个字段）。 */
export interface EnvEntriesInput {
  envMode: EnvTier;
  provider: string;
}

/**
 * 环境资源卡片（按档位取自不同真相源，对齐 Web ``environmentEntries`` useMemo）。
 *
 * - ``isolated``：任务级已选集合（初始为空，从资源中心添加后才有）。
 * - ``shared``：环境详情里的配置资源，带 state 徽标。
 * - ``system``：节点本机清单，**按 readers 过滤**——只列所选客户端会加载的资源，
 *   否则会把别的编辑器专属资源也摆出来，跟用户在节点详情里看到的对不上。
 *   readers 为空（旧节点上报不了归属）时不过滤，宁可多显示。
 */
export function buildEnvironmentEntries(
  _draft: EnvEntriesInput,
  sources: {
    envResources: EnvResourceLike[] | null;
    systemResources: Record<string, SystemEntryLike[]> | null;
  },
): Record<'skill' | 'plugin' | 'mcp', ResourceItem[]> {
  const out: Record<'skill' | 'plugin' | 'mcp', ResourceItem[]> = { skill: [], plugin: [], mcp: [] };

  if (_draft.envMode === 'shared') {
    for (const entry of sources.envResources || []) {
      const badge = entry.state === 'installed' ? '环境自带'
        : entry.state === 'pending' ? '环境待同步'
          : '环境配置';
      out[entry.kind]?.push({
        id: entry.resource_id,
        name: entry.name,
        display_name: entry.name,
        description: entry.version ? `v${entry.version}` : undefined,
        __badge: badge,
      });
    }
    return out;
  }

  // system：按所选客户端的 readers 过滤。
  for (const [kind, rows] of Object.entries(sources.systemResources || {})) {
    if (kind !== 'skill' && kind !== 'plugin' && kind !== 'mcp') continue;
    for (const entry of rows || []) {
      if (entry.readers.length > 0 && !entry.readers.includes(_draft.provider)) continue;
      out[kind].push({
        id: `${kind}:${entry.name}`,
        name: entry.name,
        display_name: entry.name,
        description: entry.version ? `v${entry.version}` : entry.description || undefined,
        __badge: entry.platform_managed ? '平台已装' : '本机已有',
      });
    }
  }
  return out;
}

/** {@link buildEnvironmentEntries} 需要的环境资源形状（避免循环依赖 api 层）。 */
export interface EnvResourceLike {
  kind: 'skill' | 'mcp' | 'plugin';
  resource_id: string;
  name: string;
  version: string;
  state?: 'installed' | 'pending' | 'config';
}

/** {@link buildEnvironmentEntries} 需要的系统清单条目形状。 */
export interface SystemEntryLike {
  name: string;
  version: string;
  description: string;
  readers: string[];
  platform_managed: boolean;
}

/** 速率限制字段定义（key=写入 rate_limit 的字段名）。与 Web api-key-fields 同源。 */
const RATE_LIMIT_FIELDS = [
  'requests_per_minute',
  'tokens_per_minute',
  'requests_per_5h',
  'tokens_per_day',
  'requests_per_day',
  'tokens_per_week',
  'requests_per_week',
  'concurrent_requests',
  'max_ips',
] as const;

export type RateLimitState = Partial<Record<(typeof RATE_LIMIT_FIELDS)[number] | 'ip_window_seconds', string>>;

/** 速率限制草稿 → 负载（对齐 Web ``buildRateLimitPayload``）：>0 才写。 */
export function buildRateLimitPayload(state: RateLimitState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of RATE_LIMIT_FIELDS) {
    const raw = Number(state[key]);
    if (Number.isFinite(raw) && raw > 0) out[key] = raw;
  }
  // IP 刷新区间只在 max_ips>0 时才有意义。
  const ips = Number(state.max_ips);
  const window = Number(state.ip_window_seconds);
  if (Number.isFinite(ips) && ips > 0 && Number.isFinite(window) && window > 0) {
    out.ip_window_seconds = window;
  }
  return out;
}

/** 创建任务草稿：两步向导共用的全部可提交状态。 */
export interface CreateTaskDraft {
  // ── 第一步：环境 ──────────────────────────────────────────────────────────
  nodeId: string;
  provider: string;
  envMode: EnvTier;
  envId: string;
  envName: string;
  /** 环境档 = shared/system 时，该节点是否开启了系统环境（system 档提交前校验）。 */
  systemEnvAllowed: boolean;
  // shared/system 档：环境自带资源的激活子集（按环境卡片 id）。
  activeResources: Record<'skill' | 'plugin' | 'mcp', Set<string>>;

  // ── 第二步：任务 ──────────────────────────────────────────────────────────
  content: string;
  intent: TaskIntent;
  mode: string;
  parentKeyId: string;
  /** 可用模型。**空 = 不限制**（服务端同源写子 Key model_whitelist）。 */
  selectedModels: string[];
  editorMode: EditorScopeMode;
  selectedEditors: string[];
  rateLimit: RateLimitState;
  maxRequests: string;
  maxTotalTokens: string;
  expiresAt: string;
  selectionStrategy: string;
  promptId: string;
  /** Codex 专用：来自客户端 metadata 的 installation_id。 */
  expectedClientId: string;

  // ── 项目 / 仓库 ───────────────────────────────────────────────────────────
  projectId: string;
  gitIdentityId: string;
  repoUrl: string;
  branchMode: 'default' | 'existing' | 'auto';
  branch: string;

  // ── 路由参数 ──────────────────────────────────────────────────────────────
  issueId: string;
  issueType?: IssueTaskType;
}

/** 选择策略默认值（省略=服务端默认 intelligent，不必下发）。 */
export const DEFAULT_SELECTION_STRATEGY = 'intelligent';
export const DEFAULT_EDITOR_MODE: EditorScopeMode = 'current';

/** 新建草稿：默认值与 Web 弹框一致（provider=claude、intent=fix、模型不选）。 */
export function defaultDraft(overrides: Partial<CreateTaskDraft> = {}): CreateTaskDraft {
  return {
    nodeId: '',
    provider: 'claude',
    envMode: 'isolated',
    envId: '',
    envName: '',
    systemEnvAllowed: false,
    activeResources: { skill: new Set(), plugin: new Set(), mcp: new Set() },
    content: '',
    intent: overrides.issueId ? 'analysis' : 'fix',
    mode: '',
    parentKeyId: '',
    selectedModels: [],
    editorMode: DEFAULT_EDITOR_MODE,
    selectedEditors: [],
    rateLimit: {},
    maxRequests: '',
    maxTotalTokens: '',
    expiresAt: '',
    selectionStrategy: DEFAULT_SELECTION_STRATEGY,
    promptId: '',
    expectedClientId: '',
    projectId: '',
    gitIdentityId: '',
    repoUrl: '',
    branchMode: 'default',
    branch: '',
    issueId: '',
    ...overrides,
  };
}

/** {@link buildCreateTaskPayload} 需要的、不属于草稿的派生输入。 */
export interface BuildPayloadContext {
  /** 环境资源卡片（按档位来自环境详情 / 系统清单）。 */
  environmentEntries: Record<'skill' | 'plugin' | 'mcp', ResourceItem[]>;
}

/** 提交前校验。返回 null 表示可提交，否则是给用户看的错误文案。 */
export function validateDraft(draft: CreateTaskDraft): string | null {
  if (!draft.nodeId) return '请选择执行节点';
  if (!draft.parentKeyId) return '请选择父 API Key';
  if (draft.envMode === 'shared' && !draft.envId) return '请选择共用环境';
  if (draft.envMode === 'system' && !draft.systemEnvAllowed) {
    return '该节点未开启系统环境，请换一个节点或改用其他环境';
  }
  // Codex 需要预注册客户端实例 + 首条内容，否则网关无法把首个请求绑定到本任务。
  if (draft.provider === 'codex' && !draft.expectedClientId.trim()) return 'Codex 任务需要 installation_id';
  if (draft.provider === 'codex' && !draft.content.trim()) return 'Codex 任务需要填写首条内容';
  if (draft.branchMode === 'existing' && !draft.branch.trim()) return '选择已有分支时必须填写分支名';
  return null;
}

/**
 * 草稿 → 创建任务负载（对齐 Web ``submit()``）。**内容可为空**：为空则建一个等待
 * 用户输入的任务，第一条消息在详情页发。
 *
 * 资源归环境（用户口径）：任务不携带技能/插件/MCP 配置——skill_ids/plugin_ids/
 * mcp_config 全部不再下发；环境自带资源的「激活子集」active_skills/active_plugins
 * 保留（名字级收窄，不安装不卸载，全勾 = 不发 = 节点默认全激活）。
 */
export function buildCreateTaskPayload(draft: CreateTaskDraft, ctx: BuildPayloadContext) {
  const text = draft.content.trim();
  const mapping = resolveTaskIntent(draft.intent, draft.issueType);
  const isIsolated = draft.envMode === 'isolated';

  // shared/system 档：任务只发「本次激活子集」。全勾 = 不发（节点默认全激活），
  // 部分勾 = 只发勾选的名字（与节点侧 activeSkillNames 的枚举名一致）。
  // 注意空列表**不可表达**「一个都不用」，故全勾必须省略而非发全量。
  const activeNames = (kind: 'skill' | 'plugin'): string[] | undefined => {
    if (isIsolated) return undefined;
    const all = ctx.environmentEntries[kind];
    if (all.length === 0) return undefined;
    const kept = all
      .filter((item) => draft.activeResources[kind].has(String(item.id)))
      .map((item) => String(item.name));
    return kept.length < all.length ? kept : undefined;
  };
  const activeSkills = activeNames('skill');
  const activePlugins = activeNames('plugin');

  // 可用编辑器单选 → editor_provider_whitelist：current=只允许当前客户端；
  // specified=多选；all=不发（继承父级）。
  const editorWhitelist: string[] | undefined =
    draft.editorMode === 'current' ? [draft.provider]
      : draft.editorMode === 'specified' ? draft.selectedEditors
        : undefined;
  const rateLimitPayload = buildRateLimitPayload(draft.rateLimit);
  const expiresAtSeconds = draft.expiresAt ? new Date(draft.expiresAt).getTime() / 1000 : undefined;

  const extra = {
    ...(draft.projectId ? { project_id: draft.projectId } : {}),
    ...(draft.issueId ? { issue_id: draft.issueId } : {}),
  };

  return {
    content: text,
    node_id: draft.nodeId,
    provider: draft.provider as never,
    cli_name: draft.provider as never,
    parent_api_key_id: Number(draft.parentKeyId),
    // isolated 不下发（节点默认）；shared 带 env_id；system 仅在节点开启时下发。
    ...(draft.envMode === 'shared' && draft.envId
      ? { env_mode: 'shared' as const, env_id: draft.envId, env_name: draft.envName }
      : {}),
    ...(draft.envMode === 'system' && draft.systemEnvAllowed ? { env_mode: 'system' as const } : {}),
    ...(activeSkills ? { active_skills: activeSkills } : {}),
    ...(activePlugins ? { active_plugins: activePlugins } : {}),
    // 可用模型：空 = 不限制（服务端同源写 models_snapshot 与子 Key model_whitelist）。
    ...(draft.selectedModels.length ? { models: draft.selectedModels } : {}),
    ...(draft.mode ? { mode: draft.mode } : {}),
    ...((draft.maxRequests || draft.maxTotalTokens) ? {
      usage_limit: {
        ...(draft.maxRequests ? { max_requests: Number(draft.maxRequests) } : {}),
        ...(draft.maxTotalTokens ? { max_total_tokens: Number(draft.maxTotalTokens) } : {}),
      },
    } : {}),
    ...(Object.keys(rateLimitPayload).length ? { rate_limit: rateLimitPayload } : {}),
    ...(editorWhitelist ? { editor_provider_whitelist: editorWhitelist } : {}),
    ...(draft.selectionStrategy && draft.selectionStrategy !== DEFAULT_SELECTION_STRATEGY
      ? { selection_strategy: draft.selectionStrategy } : {}),
    ...(Number.isFinite(expiresAtSeconds) ? { expires_at: expiresAtSeconds } : {}),
    ...(draft.promptId ? { prompt_id: draft.promptId } : {}),
    ...(draft.gitIdentityId ? { git_identity_id: draft.gitIdentityId } : {}),
    ...(draft.repoUrl ? {
      repo: {
        repo_url: draft.repoUrl,
        branch_mode: draft.branchMode,
        ...(draft.branchMode === 'existing' && draft.branch.trim() ? { branch: draft.branch.trim() } : {}),
      },
    } : {}),
    ...(Object.keys(extra).length ? { extra } : {}),
    task_type: mapping.taskType,
    sub_type: mapping.subType,
    task_role: mapping.taskRole,
    ...(draft.provider === 'codex' ? {
      expected_client_id: draft.expectedClientId.trim(),
      bootstrap_content: text,
    } : {}),
  };
}
