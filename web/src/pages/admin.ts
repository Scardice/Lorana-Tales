interface LogSize {
  storedBytes?: number;
  encodedBytes?: number;
  compressedBytes?: number;
  decodedBytes?: number;
}

interface LogSummary {
  key: string;
  viewUrl?: string;
  name: string;
  client?: string;
  version?: string;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
  uploaderIp?: string;
  messageCount?: number;
  size?: LogSize;
}

interface LogListResponse {
  items: LogSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  query: string;
}

interface LogDetailResponse extends LogSummary {
  content?: string;
}

interface SessionResponse {
  authenticated: boolean;
  accountMode?: boolean;
  mode?: "root" | "account" | "none";
}

interface AccountStorage { group:string; usedBytes:number; quotaBytes:number; maxProjects:number; projectCount:number; retentionDays:number; quotaSource:"group"|"user"; retentionSource:"group"|"user"; }
interface AccountUser { id:string; email:string; username:string; nickname:string; displayName:string; role:"user"|"admin"; group:string; quotaMbOverride:number|null; retentionDaysOverride:number|null; status:"active"|"disabled"|"banned"; banReason:string; banUntil:string; projectCount?:number; storage?:AccountStorage; }
interface AccountGroupPolicy { name:string; quota_mb:number; max_projects:number; retention_days:number; }
interface AccountPolicies { defaultGroup:string; adminGroup:string; groups:AccountGroupPolicy[]; }
interface UserProject { id:string; title:string; revision:number; username:string; nickname:string; email:string; updatedAt:string; }

interface DeleteResponse {
  deleted?: string[];
  missing?: string[];
  errors?: Array<{ key: string; error: string }>;
}

class AdminApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing required element: ${selector}`);
  return element;
}

const state = {
  authenticated: false,
  authMode: "none" as "root" | "account" | "none",
  page: 1,
  pageSize: 20,
  total: 0,
  totalPages: 1,
  query: "",
  selected: new Set<string>(),
  currentDetailKey: "",
  currentDetailViewUrl: "",
};

const els = {
  loginView: requireElement<HTMLElement>("#loginView"),
  loginIntro: requireElement<HTMLElement>("#loginIntro"),
  adminView: requireElement<HTMLElement>("#adminView"),
  logoutButton: requireElement<HTMLButtonElement>("#logoutButton"),
  loginForm: requireElement<HTMLFormElement>("#loginForm"),
  password: requireElement<HTMLInputElement>("#password"),
  loginError: requireElement<HTMLElement>("#loginError"),
  searchForm: requireElement<HTMLFormElement>("#searchForm"),
  searchInput: requireElement<HTMLInputElement>("#searchInput"),
  pageSizeSelect: requireElement<HTMLSelectElement>("#pageSizeSelect"),
  resetButton: requireElement<HTMLButtonElement>("#resetButton"),
  refreshButton: requireElement<HTMLButtonElement>("#refreshButton"),
  cleanupButton: requireElement<HTMLButtonElement>("#cleanupButton"),
  maintenanceButton: requireElement<HTMLButtonElement>("#maintenanceButton"),
  deleteSelectedButton: requireElement<HTMLButtonElement>(
    "#deleteSelectedButton",
  ),
  filterInfo: requireElement<HTMLElement>("#filterInfo"),
  selectionCount: requireElement<HTMLElement>("#selectionCount"),
  listStatus: requireElement<HTMLElement>("#listStatus"),
  logList: requireElement<HTMLElement>("#logList"),
  totalCount: requireElement<HTMLElement>("#totalCount"),
  pageInfo: requireElement<HTMLElement>("#pageInfo"),
  sizeInfo: requireElement<HTMLElement>("#sizeInfo"),
  pagerText: requireElement<HTMLElement>("#pagerText"),
  prevButton: requireElement<HTMLButtonElement>("#prevButton"),
  nextButton: requireElement<HTMLButtonElement>("#nextButton"),
  drawer: requireElement<HTMLElement>("#drawer"),
  closeDrawer: requireElement<HTMLButtonElement>("#closeDrawer"),
  openPainterButton: requireElement<HTMLButtonElement>("#openPainterButton"),
  rawExportButton: requireElement<HTMLButtonElement>("#rawExportButton"),
  deleteDetailButton: requireElement<HTMLButtonElement>("#deleteDetailButton"),
  detailName: requireElement<HTMLElement>("#detailName"),
  detailKey: requireElement<HTMLElement>("#detailKey"),
  detailCount: requireElement<HTMLElement>("#detailCount"),
  detailSize: requireElement<HTMLElement>("#detailSize"),
  detailClient: requireElement<HTMLElement>("#detailClient"),
  detailVersion: requireElement<HTMLElement>("#detailVersion"),
  detailTime: requireElement<HTMLElement>("#detailTime"),
  detailIp: requireElement<HTMLElement>("#detailIp"),
  detailContent: requireElement<HTMLElement>("#detailContent"),
  createUserForm: requireElement<HTMLFormElement>("#createUserForm"),
  newUserEmail: requireElement<HTMLInputElement>("#newUserEmail"),
  newUserName: requireElement<HTMLInputElement>("#newUserName"),
  newUserPassword: requireElement<HTMLInputElement>("#newUserPassword"),
  newUserRole: requireElement<HTMLSelectElement>("#newUserRole"),
  newUserGroup: requireElement<HTMLSelectElement>("#newUserGroup"),
  refreshUsersButton: requireElement<HTMLButtonElement>("#refreshUsersButton"),
  userStatus: requireElement<HTMLElement>("#userStatus"),
  userList: requireElement<HTMLElement>("#userList"),
  refreshProjectsButton: requireElement<HTMLButtonElement>("#refreshProjectsButton"),
  projectStatus: requireElement<HTMLElement>("#projectStatus"),
  projectList: requireElement<HTMLElement>("#projectList"),
  userEditBackdrop: requireElement<HTMLElement>("#userEditBackdrop"),
  userEditForm: requireElement<HTMLFormElement>("#userEditForm"),
  closeUserEdit: requireElement<HTMLButtonElement>("#closeUserEdit"),
  cancelUserEdit: requireElement<HTMLButtonElement>("#cancelUserEdit"),
  userEditIdentity: requireElement<HTMLElement>("#userEditIdentity"),
  editUserNickname: requireElement<HTMLInputElement>("#editUserNickname"),
  editUserUsername: requireElement<HTMLInputElement>("#editUserUsername"),
  editUserEmail: requireElement<HTMLInputElement>("#editUserEmail"),
  editUserRole: requireElement<HTMLSelectElement>("#editUserRole"),
  editUserGroup: requireElement<HTMLSelectElement>("#editUserGroup"),
  editUserQuota: requireElement<HTMLInputElement>("#editUserQuota"),
  editUserRetention: requireElement<HTMLInputElement>("#editUserRetention"),
  editPolicyPreview: requireElement<HTMLElement>("#editPolicyPreview"),
};

let accountPolicies: AccountPolicies = { defaultGroup:"default", adminGroup:"admin", groups:[] };
let editingUser: AccountUser | null = null;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatBytes(value: number | undefined): string {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let size = bytes / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[index]}`;
}

function formatTime(value: string | undefined): string {
  if (!value) return "unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function getSizeStats(size?: LogSize): string[] {
  return [
    `存储 ${formatBytes(size?.storedBytes || 0)}`,
    `压缩 ${formatBytes(size?.compressedBytes || 0)}`,
    `内容 ${formatBytes(size?.decodedBytes || 0)}`,
  ];
}

function formatSizeStats(size?: LogSize): string {
  return getSizeStats(size).join(" / ");
}

function formatSizeStatsBlock(size?: LogSize): string {
  return getSizeStats(size)
    .map((line) => `<span>${line}</span>`)
    .join("");
}

type ToastType = "success" | "error" | "warning" | "info";

const toastIcons: Record<ToastType, string> = {
  success: "✓",
  error: "✗",
  warning: "!",
  info: "i",
};

function showAdminToast(message: string, type: ToastType = "info"): void {
  const host =
    document.getElementById("toast-host") ||
    (() => {
      const el = document.createElement("div");
      el.id = "toast-host";
      Object.assign(el.style, {
        position: "fixed",
        top: "22px",
        left: "50%",
        zIndex: "100",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "8px",
        pointerEvents: "none",
        width: "min(460px, calc(100vw - 32px))",
        transform: "translateX(-50%)",
      });
      document.body.appendChild(el);
      return el;
    })();

  const el = document.createElement("div");
  el.className = `toast toast--${type}`;
  const icon = document.createElement("span");
  icon.className = "toast__icon";
  icon.textContent = toastIcons[type];
  const text = document.createElement("span");
  text.textContent = message;
  el.append(icon, text);
  host.appendChild(el);

  setTimeout(() => {
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

function setBusy(
  button: HTMLButtonElement,
  busy: boolean,
  label?: string,
): void {
  if (label !== undefined) button.textContent = label;
  button.disabled = busy;
}

function closeDrawer(): void {
  state.currentDetailKey = "";
  state.currentDetailViewUrl = "";
  els.drawer.classList.add("hidden");
  els.drawer.setAttribute("aria-hidden", "true");
  els.openPainterButton.disabled = true;
}

function showLogin() {
  state.authenticated = false;
  state.authMode = "none";
  state.selected.clear();
  closeDrawer();
  els.loginView.classList.remove("hidden");
  els.adminView.classList.add("hidden");
  els.logoutButton.classList.add("hidden");
  updateSelectionUi();
  els.password.focus();
}

function showAdmin(mode: "root" | "account" = "root") {
  state.authenticated = true;
  state.authMode = mode;
  els.loginView.classList.add("hidden");
  els.adminView.classList.remove("hidden");
  els.logoutButton.classList.remove("hidden");
}

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const csrf = decodeURIComponent(document.cookie.split("; ").find((item) => item.startsWith("scardice_account_csrf="))?.split("=").slice(1).join("=") || "");
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const text = await response.text();
  let body: Record<string, unknown> = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text };
    }
  }
  if (!response.ok) {
    throw new AdminApiError(
      String(body.error || `HTTP ${response.status}`),
      response.status,
    );
  }
  return body as T;
}

async function checkSession() {
  try {
    const session = await api<SessionResponse>("/admin/api/session");
    if (session.authenticated) {
      showAdmin(session.mode === "account" ? "account" : "root");
      await loadLogs();
      await loadAccountPolicies();
      await Promise.all([loadUsers(), loadProjects()]);
    } else {
      showLogin();
      if (session.accountMode) {
        els.loginForm.hidden = true;
        els.loginIntro.textContent = "账号模式已启用，配置文件管理密码在此模式下不会生效。";
        els.loginError.innerHTML = '<a href="/story">返回编辑器</a>，从共享顶栏登录管理员账号后再进入这里。';
      } else {
        els.loginIntro.textContent = "输入 config.toml 中的管理密码；未配置时使用服务启动日志里的临时 UUID。";
        els.loginForm.hidden = false;
      }
    }
  } catch {
    showLogin();
  }
}

async function login(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  els.loginError.textContent = "";
  try {
    await api<SessionResponse>("/admin/api/login", {
      method: "POST",
      body: JSON.stringify({ password: els.password.value }),
    });
    els.password.value = "";
    showAdmin("root");
    await loadLogs();
    await loadAccountPolicies();
    await Promise.all([loadUsers(), loadProjects()]);
  } catch (error) {
    const status = error instanceof AdminApiError ? error.status : 0;
    els.loginError.textContent =
      status === 429 ? "失败次数过多，请稍后再试。" : "密码不正确。";
  }
}

async function logout(): Promise<void> {
  await api<SessionResponse>(state.authMode === "account" ? "/api/account/logout" : "/admin/api/logout", { method: "POST", body: "{}" }).catch(
    () => {},
  );
  showLogin();
}

function updateFilterInfo(): void {
  els.filterInfo.textContent = state.query
    ? `筛选：${state.query}`
    : "最近上传";
}

function updateSelectionUi(): void {
  const count = state.selected.size;
  els.selectionCount.textContent = `已选 ${count}`;
  els.deleteSelectedButton.disabled = count === 0;
}

function renderList(items: LogSummary[]): void {
  updateFilterInfo();

  if (!items.length) {
    els.logList.classList.add("hidden");
    els.listStatus.classList.remove("hidden");
    els.listStatus.textContent = state.query
      ? "没有匹配的日志记录"
      : "暂无日志，最近上传会显示在这里";
    return;
  }

  els.listStatus.classList.add("hidden");
  els.logList.classList.remove("hidden");
  els.logList.innerHTML = items
    .map((item) => {
      const checked = state.selected.has(item.key) ? "checked" : "";
      return `
        <div class="log-row">
          <label class="check-cell" aria-label="选择 ${escapeHtml(item.name)}">
            <input type="checkbox" data-select="${escapeHtml(item.key)}" ${checked} />
          </label>
          <div class="log-name">
            <strong title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</strong>
            <code>${escapeHtml(item.key)}</code>
          </div>
          <div class="metric">
            <span>消息条数</span>
            <strong>${Number(item.messageCount || 0).toLocaleString()}</strong>
          </div>
          <div class="metric metric--size">
            <span>占用空间</span>
            <strong class="metric-size-lines" aria-label="${escapeHtml(formatSizeStats(item.size))}">
              ${formatSizeStatsBlock(item.size)}
            </strong>
          </div>
          <div class="time">
            <span>上传时间</span>
            <strong>${escapeHtml(formatTime(item.createdAt))}</strong>
          </div>
          <div class="ip">
            <span>上传 IP</span>
            <strong>${escapeHtml(item.uploaderIp || "unknown")}</strong>
	          </div>
	          <div class="row-actions">
	            <button class="button primary" type="button" data-open="${escapeHtml(item.key)}">查看</button>
	            <button class="button danger" type="button" data-delete="${escapeHtml(item.key)}">删除</button>
	          </div>
        </div>
      `;
    })
    .join("");
}

function updatePager() {
  els.totalCount.textContent = state.total.toLocaleString();
  els.pageInfo.textContent = `${state.page} / ${state.totalPages}`;
  els.sizeInfo.textContent = String(state.pageSize);
  els.pagerText.textContent = `${state.page} / ${state.totalPages}`;
  els.prevButton.disabled = state.page <= 1;
  els.nextButton.disabled = state.page >= state.totalPages;
}

async function loadLogs() {
  els.listStatus.classList.remove("hidden");
  els.listStatus.textContent = "加载中";
  els.logList.classList.add("hidden");

  const params = new URLSearchParams({
    page: String(state.page),
    pageSize: String(state.pageSize),
  });
  if (state.query) params.set("q", state.query);

  try {
    const data = await api<LogListResponse>(
      `/admin/api/logs?${params.toString()}`,
    );
    state.page = data.page;
    state.pageSize = data.pageSize;
    state.total = data.total;
    state.totalPages = data.totalPages;
    renderList(data.items || []);
    updatePager();
    updateSelectionUi();
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      showLogin();
      return;
    }
    els.listStatus.textContent = "加载失败";
  }
}

async function openDetail(key: string): Promise<void> {
  state.currentDetailKey = key;
  state.currentDetailViewUrl = "";
  els.drawer.classList.remove("hidden");
  els.drawer.setAttribute("aria-hidden", "false");
  els.detailName.textContent = "加载中";
  els.detailKey.textContent = key;
  els.detailCount.textContent = "0";
  els.detailSize.textContent = "0 B";
  els.detailClient.textContent = "unknown";
  els.detailVersion.textContent = "unknown";
  els.detailTime.textContent = "unknown";
  els.detailIp.textContent = "unknown";
  els.detailContent.textContent = "加载中";
  els.openPainterButton.disabled = true;

  try {
    const detail = await api<LogDetailResponse>(
      `/admin/api/logs/${encodeURIComponent(key)}`,
    );
    state.currentDetailKey = detail.key || key;
    state.currentDetailViewUrl = detail.viewUrl || "";
    els.detailName.textContent = detail.name || "unknown";
    els.detailKey.textContent = detail.key || key;
    els.detailCount.textContent = Number(
      detail.messageCount || 0,
    ).toLocaleString();
    els.detailSize.textContent = formatSizeStats(detail.size);
    els.detailClient.textContent = detail.client || "unknown";
    els.detailVersion.textContent = detail.version || "unknown";
    els.detailTime.textContent = formatTime(detail.createdAt);
    els.detailIp.textContent = detail.uploaderIp || "unknown";
    els.detailContent.textContent = detail.content || "";
    els.openPainterButton.disabled = !state.currentDetailViewUrl;
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      showLogin();
      return;
    }
    els.detailName.textContent = "读取失败";
    els.detailContent.textContent =
      error instanceof Error ? error.message : "unknown error";
  }
}

async function deleteKeys(keys: string[]): Promise<DeleteResponse | null> {
  if (!keys.length) return null;
  const label =
    keys.length === 1 ? "删除这条日志？" : `删除选中的 ${keys.length} 条日志？`;
  if (!window.confirm(label)) return null;

  const result = await api<DeleteResponse>("/admin/api/logs/delete", {
    method: "POST",
    body: JSON.stringify({ keys }),
  });
  for (const key of keys) state.selected.delete(key);
  updateSelectionUi();
  return result;
}

async function deleteAndRefresh(keys: string[]): Promise<void> {
  try {
    const result = await deleteKeys(keys);
    if (!result) return;
    if (state.currentDetailKey && keys.includes(state.currentDetailKey)) {
      closeDrawer();
    }
    await loadLogs();
    const errorCount = result.errors?.length || 0;
    if (errorCount) showAdminToast(`有 ${errorCount} 条删除失败。`, "error");
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      showLogin();
      return;
    }
    showAdminToast(
      error instanceof Error ? error.message : "删除失败",
      "error",
    );
  }
}

async function runCleanup(): Promise<void> {
  const original = els.cleanupButton.textContent || "清理过期";
  setBusy(els.cleanupButton, true, "清理中");
  try {
    const result = await api<{ deletedCount?: number }>("/admin/api/cleanup", {
      method: "POST",
      body: JSON.stringify({}),
    });
    await loadLogs();
    showAdminToast(
      `已清理 ${Number(result.deletedCount || 0).toLocaleString()} 条过期日志。`,
      "success",
    );
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      showLogin();
      return;
    }
    showAdminToast(
      error instanceof Error ? error.message : "清理失败",
      "error",
    );
  } finally {
    setBusy(els.cleanupButton, false, original);
  }
}

async function runMaintenance(): Promise<void> {
  const original = els.maintenanceButton.textContent || "维护数据库";
  setBusy(els.maintenanceButton, true, "维护中");
  try {
    const result = await api<{ integrity?: string; vacuumed?: boolean }>(
      "/admin/api/database/maintenance",
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    );
    await loadLogs();
    showAdminToast(
      `数据库检查完成：${result.integrity || "unknown"}${result.vacuumed ? "，已执行 VACUUM" : ""}。`,
      "info",
    );
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      showLogin();
      return;
    }
    showAdminToast(
      error instanceof Error ? error.message : "维护失败",
      "error",
    );
  } finally {
    setBusy(els.maintenanceButton, false, original);
  }
}

function groupOptions(selected = ""): string {
  return accountPolicies.groups.map((group) => `<option value="${escapeHtml(group.name)}"${group.name === selected ? " selected" : ""}>${escapeHtml(group.name)}</option>`).join("");
}

async function loadAccountPolicies(): Promise<void> {
  try {
    accountPolicies = await api<AccountPolicies>("/admin/api/account-policies");
    els.newUserGroup.innerHTML = groupOptions(accountPolicies.defaultGroup);
    els.editUserGroup.innerHTML = groupOptions(accountPolicies.defaultGroup);
  } catch {
    accountPolicies = { defaultGroup:"default", adminGroup:"admin", groups:[
      { name:"default", quota_mb:256, max_projects:100, retention_days:180 },
      { name:"advanced", quota_mb:2048, max_projects:1000, retention_days:365 },
      { name:"admin", quota_mb:8192, max_projects:5000, retention_days:0 },
    ] };
    els.newUserGroup.innerHTML = groupOptions(accountPolicies.defaultGroup);
    els.editUserGroup.innerHTML = groupOptions(accountPolicies.defaultGroup);
  }
}

function retentionText(days: number): string { return days === 0 ? "永久" : `${days} 天`; }

function listFilter(inputId:string,outputId:string,list:HTMLElement){
  const input=requireElement<HTMLInputElement>(inputId),output=requireElement<HTMLOutputElement>(outputId);
  const refresh=()=>{
    const query=input.value.trim().toLowerCase();
    let shown=0;
    list.querySelectorAll<HTMLElement>(".user-row").forEach(row=>{
      row.hidden=!(row.textContent||"").toLowerCase().includes(query);
      if(!row.hidden)shown++;
    });
    output.value=shown+" / "+list.childElementCount;
  };
  input.addEventListener("input",refresh);
  return refresh;
}
const filterUsers=listFilter("#filterUsers","#matchedUsers",els.userList);
const filterProjects=listFilter("#filterProjects","#matchedProjects",els.projectList);

function renderUsers(items: AccountUser[]): void {
  els.userList.innerHTML = items.map((user) => `<article class="user-row" data-user-id="${escapeHtml(user.id)}">
    <div class="user-row__name"><strong>${escapeHtml(user.nickname || user.displayName || user.username)}</strong><small>@${escapeHtml(user.username)} · ${escapeHtml(user.email)}</small><div class="user-row__tags"><span class="pill">${user.role === "admin" ? "管理员" : "用户"}</span><span class="pill">${escapeHtml(user.group || "default")} 组</span><span class="pill">${user.status === "banned" ? `已封禁：${escapeHtml(user.banReason)}` : user.status === "disabled" ? "已停用" : "正常"}</span></div></div>
    <div class="user-row__policy"><span class="user-row__metric"><small>存储空间</small><strong>${formatBytes(user.storage?.usedBytes)} / ${formatBytes(user.storage?.quotaBytes)}</strong></span><span class="user-row__metric"><small>云端工程</small><strong>${user.storage?.projectCount ?? user.projectCount ?? 0} / ${user.storage?.maxProjects ?? "-"}</strong></span><span class="user-row__metric"><small>不活跃期限</small><strong>${retentionText(user.storage?.retentionDays ?? 0)}${user.storage?.retentionSource === "user" ? " · 单独" : " · 随组"}</strong></span></div>
    <div class="user-row__actions"><button class="button" data-user-action="edit">编辑</button><button class="button" data-user-action="password">改密码</button><button class="button warning" data-user-action="status">${user.status === "active" ? "封禁/停用" : "恢复"}</button><button class="button danger" data-user-action="delete">删除</button></div>
  </article>`).join("");
  els.userList.querySelectorAll<HTMLElement>("[data-user-action]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest<HTMLElement>("[data-user-id]"); const user = items.find((item) => item.id === row?.dataset.userId); if (user) manageUser(user, button.dataset.userAction || "");
  }));
}

function updatePolicyPreview(): void {
  if (!editingUser) return;
  const groupName = els.editUserRole.value === "admin" ? accountPolicies.adminGroup : els.editUserGroup.value;
  const group = accountPolicies.groups.find((item) => item.name === groupName);
  const quota = els.editUserQuota.value ? Number(els.editUserQuota.value) : Number(group?.quota_mb || 0);
  const retention = els.editUserRetention.value !== "" ? Number(els.editUserRetention.value) : Number(group?.retention_days || 0);
  els.editUserGroup.value = groupName;
  els.editUserGroup.disabled = els.editUserRole.value === "admin";
  els.editPolicyPreview.innerHTML = `<span><small>生效用户组</small><strong>${escapeHtml(groupName)}</strong></span><span><small>生效存储额度</small><strong>${quota.toLocaleString()} MB</strong></span><span><small>生效清理期限</small><strong>${retentionText(retention)}</strong></span>`;
}

function openUserEditor(user: AccountUser): void {
  editingUser = user;
  els.userEditIdentity.textContent = `@${user.username} · ${user.email}`;
  els.editUserNickname.value = user.nickname || user.displayName || user.username;
  els.editUserUsername.value = user.username;
  els.editUserEmail.value = user.email;
  els.editUserRole.value = user.role;
  els.editUserGroup.innerHTML = groupOptions(user.group);
  els.editUserQuota.value = user.quotaMbOverride === null ? "" : String(user.quotaMbOverride);
  els.editUserRetention.value = user.retentionDaysOverride === null ? "" : String(user.retentionDaysOverride);
  updatePolicyPreview();
  els.userEditBackdrop.classList.remove("hidden");
  els.userEditBackdrop.setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => els.editUserNickname.focus());
}

function closeUserEditor(): void {
  editingUser = null;
  els.userEditBackdrop.classList.add("hidden");
  els.userEditBackdrop.setAttribute("aria-hidden", "true");
}

async function saveUserEditor(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  if (!editingUser) return;
  const quotaMbOverride = els.editUserQuota.value.trim() === "" ? null : Number(els.editUserQuota.value);
  const retentionDaysOverride = els.editUserRetention.value.trim() === "" ? null : Number(els.editUserRetention.value);
  if ((quotaMbOverride !== null && (!Number.isInteger(quotaMbOverride) || quotaMbOverride < 1)) || (retentionDaysOverride !== null && (!Number.isInteger(retentionDaysOverride) || retentionDaysOverride < 0))) {
    showAdminToast("额度须为正整数；期限须留空、填 0 或正整数", "warning"); return;
  }
  try {
    await api(`/admin/api/users/${encodeURIComponent(editingUser.id)}`, { method:"PATCH", body:JSON.stringify({
      email:els.editUserEmail.value, username:els.editUserUsername.value, nickname:els.editUserNickname.value,
      role:els.editUserRole.value, group:els.editUserGroup.value, quotaMbOverride, retentionDaysOverride,
    }) });
    closeUserEditor(); showAdminToast("账户设置已保存", "success"); await loadUsers();
  } catch (error) { showAdminToast(error instanceof Error ? error.message : "账户保存失败", "error"); }
}

async function loadUsers(): Promise<void> {
  els.userStatus.classList.remove("hidden"); els.userStatus.textContent = "加载账户…";
  try {
    const data = await api<{items:AccountUser[]}>("/admin/api/users?pageSize=100");
    renderUsers(data.items || []); filterUsers(); els.userStatus.classList.toggle("hidden", !!data.items?.length); if (!data.items?.length) els.userStatus.textContent = "还没有账户";
  } catch (error) {
    els.userList.innerHTML = ""; els.userStatus.textContent = error instanceof AdminApiError && error.status === 404 ? "账户功能未开启" : "账户读取失败";
  }
}

async function loadProjects(): Promise<void> {
  els.projectStatus.classList.remove("hidden"); els.projectStatus.textContent = "加载用户工程副本…";
  try {
    const data = await api<{items:UserProject[]}>("/admin/api/projects?pageSize=100");
    const items = data.items || [];
    els.projectList.innerHTML = items.map((project) => `<article class="user-row">
      <div class="user-row__name"><strong>${escapeHtml(project.title)}</strong><small>${escapeHtml(project.nickname || project.username || project.email)} · @${escapeHtml(project.username)} · 修订 ${project.revision} · ${escapeHtml(new Date(project.updatedAt).toLocaleString())}</small></div>
      <span class="pill">用户副本</span><span class="pill">${escapeHtml(project.email)}</span>
      <div class="user-row__actions"><a class="button primary" href="/story?adminProject=${encodeURIComponent(project.id)}" target="_blank" rel="noopener">打开沉浸编辑</a></div>
    </article>`).join("");
    filterProjects();
    els.projectStatus.classList.toggle("hidden", !!items.length); if (!items.length) els.projectStatus.textContent = "还没有用户云端工程副本";
  } catch (error) {
    els.projectList.innerHTML = ""; els.projectStatus.textContent = error instanceof AdminApiError && error.status === 404 ? "账户功能未开启" : "用户工程副本读取失败";
  }
}

async function chooseUserAction(user:AccountUser,action:string){
  const dialog=requireElement<HTMLDialogElement>("#userAction");
  const form=dialog.querySelector("form")!;
  const operation=form.querySelector("select")!;
  const restoring=action==="status"&&user.status!=="active";
  const choices:Record<string,string>=action==="delete"?{archive:"删除账户，归档工程",transfer:"删除账户，转移工程",delete:"删除账户及全部工程"}:
    action==="password"?{password:"设置临时密码"}:restoring?{active:"恢复账户"}:{banned:"封禁账户",disabled:"停用账户"};
  operation.replaceChildren(...Object.entries(choices).map(([key,label])=>new Option(label,key)));
  requireElement("#actionTitle").textContent=action==="delete"?"删除账户":action==="password"?"重置密码":"更改账户状态";
  requireElement("#actionTarget").textContent="@"+user.username+" · "+user.email;
  const field=(name:string)=>form.elements.namedItem(name) as HTMLInputElement;
  const update=()=>{
    const value=operation.value;
    for(const name of ["reason","until","recipient","password"]){
      const input=field(name);
      const visible=name==="reason"?["banned","disabled"].includes(value):name==="until"?value==="banned":name==="recipient"?value==="transfer":value==="password";
      input.disabled=input.parentElement!.hidden=!visible;
      input.required=visible&&name!=="until"&&value!=="disabled";
    }
    requireElement("#actionApply").textContent="确认"+choices[value];
    requireElement("#actionNote").textContent=value==="delete"?"此操作会永久删除该用户的全部工程，无法恢复。":
      action==="delete"?"确认后将删除该账户，请核对工程去向。":value==="password"?"用户下次登录必须修改密码。":value==="banned"?"必须填写封禁理由。":"";
  };
  form.reset();operation.onchange=update;update();
  requireElement<HTMLButtonElement>("#actionCancel").onclick=()=>dialog.close("cancel");
  dialog.returnValue="";
  const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
  dialog.showModal();
  requireElement<HTMLButtonElement>("#actionCancel").focus();
  await closed;
  const result=dialog.returnValue==="apply"?{value:operation.value,password:field("password").value,reason:field("reason").value.trim(),until:field("until").value,recipient:field("recipient").value.trim()}:null;
  form.reset();
  return result;
}

async function manageUser(user: AccountUser, action: string): Promise<void> {
  try {
    if (action === "edit") {
      openUserEditor(user); return;
    }
    const selected=await chooseUserAction(user,action);
    if(!selected)return;
    if(action==="password"){
      const password=selected.password;
      await api(`/admin/api/users/${encodeURIComponent(user.id)}/password`, { method:"POST", body:JSON.stringify({ password, mustChangePassword:true }) });
    } else if (action === "status") {
      if (user.status !== "active") await api(`/admin/api/users/${encodeURIComponent(user.id)}/status`, { method:"POST", body:JSON.stringify({ status:"active" }) });
      else {
        const {value:type,reason}=selected;
        if(type==="banned"&&!reason){showAdminToast("封禁必须填写理由","warning");return}
        const until=type==="banned"&&selected.until?new Date(selected.until).toISOString():"";
        await api(`/admin/api/users/${encodeURIComponent(user.id)}/status`,{method:"POST",body:JSON.stringify({status:type,reason,until})});
      }
    } else if (action === "delete") {
      const projectAction=selected.value,transferUserId=projectAction==="transfer"?selected.recipient:"";
      if(projectAction==="transfer"&&!transferUserId){showAdminToast("请填写接收用户 ID","warning");return}
      await api(`/admin/api/users/${encodeURIComponent(user.id)}`,{method:"DELETE",body:JSON.stringify({projectAction,transferUserId})});
    }
    showAdminToast("账户操作完成", "success"); await loadUsers();
  } catch (error) { showAdminToast(error instanceof Error ? error.message : "账户操作失败", "error"); }
}

async function createUser(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  try { await api("/admin/api/users", { method:"POST", body:JSON.stringify({ email:els.newUserEmail.value, username:els.newUserName.value, nickname:els.newUserName.value, password:els.newUserPassword.value, role:els.newUserRole.value, group:els.newUserGroup.value, mustChangePassword:true }) }); els.createUserForm.reset(); els.newUserGroup.value=accountPolicies.defaultGroup; showAdminToast("用户已创建", "success"); await loadUsers(); }
  catch (error) { showAdminToast(error instanceof Error ? error.message : "创建失败", "error"); }
}

function exportCurrentRaw(): void {
  if (!state.currentDetailKey) return;
  window.location.href = `/admin/api/logs/${encodeURIComponent(state.currentDetailKey)}/raw`;
}

function openCurrentPainter(): void {
  if (!state.currentDetailViewUrl) return;
  window.open(state.currentDetailViewUrl, "_blank", "noopener,noreferrer");
}

els.loginForm.addEventListener("submit", login);
els.createUserForm.addEventListener("submit", createUser);
els.userEditForm.addEventListener("submit", saveUserEditor);
els.closeUserEdit.addEventListener("click", closeUserEditor);
els.cancelUserEdit.addEventListener("click", closeUserEditor);
els.userEditBackdrop.addEventListener("click", (event) => { if (event.target === els.userEditBackdrop) closeUserEditor(); });
els.editUserRole.addEventListener("change", updatePolicyPreview);
els.editUserGroup.addEventListener("change", updatePolicyPreview);
els.editUserQuota.addEventListener("input", updatePolicyPreview);
els.editUserRetention.addEventListener("input", updatePolicyPreview);
els.newUserRole.addEventListener("change", () => {
  els.newUserGroup.value = els.newUserRole.value === "admin" ? accountPolicies.adminGroup : accountPolicies.defaultGroup;
  els.newUserGroup.disabled = els.newUserRole.value === "admin";
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !els.userEditBackdrop.classList.contains("hidden")) closeUserEditor(); });
els.refreshUsersButton.addEventListener("click", loadUsers);
els.refreshProjectsButton.addEventListener("click", loadProjects);
els.logoutButton.addEventListener("click", logout);
els.searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.query = els.searchInput.value.trim();
  state.pageSize = Number(els.pageSizeSelect.value);
  state.page = 1;
  loadLogs();
});
els.resetButton.addEventListener("click", () => {
  els.searchInput.value = "";
  state.query = "";
  state.page = 1;
  loadLogs();
});
els.refreshButton.addEventListener("click", () => {
  loadLogs();
});
els.cleanupButton.addEventListener("click", runCleanup);
els.maintenanceButton.addEventListener("click", runMaintenance);
els.deleteSelectedButton.addEventListener("click", () => {
  deleteAndRefresh([...state.selected]);
});
els.pageSizeSelect.addEventListener("change", () => {
  state.pageSize = Number(els.pageSizeSelect.value);
  state.page = 1;
  loadLogs();
});
els.prevButton.addEventListener("click", () => {
  if (state.page <= 1) return;
  state.page -= 1;
  loadLogs();
});
els.nextButton.addEventListener("click", () => {
  if (state.page >= state.totalPages) return;
  state.page += 1;
  loadLogs();
});
els.logList.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const select = target?.closest<HTMLInputElement>("[data-select]");
  if (select) {
    const key = select.getAttribute("data-select") || "";
    if (select.checked) state.selected.add(key);
    else state.selected.delete(key);
    updateSelectionUi();
    return;
  }

  const deleteButton = target?.closest<HTMLElement>("[data-delete]");
  if (deleteButton) {
    const key = deleteButton.getAttribute("data-delete");
    if (key) deleteAndRefresh([key]);
    return;
  }

  const button = target?.closest<HTMLElement>("[data-open]");
  if (!button) return;
  const key = button.getAttribute("data-open");
  if (key) openDetail(key);
});
els.closeDrawer.addEventListener("click", () => {
  closeDrawer();
});
els.rawExportButton.addEventListener("click", exportCurrentRaw);
els.openPainterButton.addEventListener("click", openCurrentPainter);
els.deleteDetailButton.addEventListener("click", () => {
  if (state.currentDetailKey) deleteAndRefresh([state.currentDetailKey]);
});
els.drawer.addEventListener("click", (event) => {
  if (event.target === els.drawer) closeDrawer();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDrawer();
});

checkSession();
