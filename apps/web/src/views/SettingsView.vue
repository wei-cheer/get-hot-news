<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Bell, CircleCheck, Connection, Key, Message, Promotion, WarningFilled } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';
import { useAppStore } from '../stores/app';
import type { PublicSettings } from '../types';

const store = useAppStore();
const loading = ref(true);
const settings = ref<PublicSettings | null>(null);
const aiStatus = ref<{ configured: boolean; model: string; mock: boolean } | null>(null);
const firecrawlAvailable = ref(false);

const aiForm = reactive({ apiKey: '', model: '', baseUrl: '' });
const firecrawlForm = reactive({ apiKey: '' });
const webhookForm = reactive({ url: '', type: 'auto' });
const emailForm = reactive({
  enabled: false,
  provider: 'qq' as 'qq' | '163' | 'gmail' | 'custom',
  user: '',
  pass: '',
  to: '',
  host: '',
  port: 465,
});

const saving = reactive({ ai: false, firecrawl: false, webhook: false, email: false });
const aiTest = ref<{ ok: boolean; message: string } | null>(null);
const webhookTest = ref<{ ok: boolean; message: string } | null>(null);
const emailTest = ref<{ ok: boolean; message: string } | null>(null);

const MODEL_OPTIONS = [
  'Qwen/Qwen2.5-7B-Instruct',
  'Qwen/Qwen3-8B',
  'Qwen/Qwen3.5-9B',
  'deepseek-ai/DeepSeek-V3',
];
const PROVIDER_OPTIONS = [
  { value: 'qq', label: 'QQ 邮箱（smtp.qq.com）' },
  { value: '163', label: '网易 163 邮箱（smtp.163.com）' },
  { value: 'gmail', label: 'Gmail（smtp.gmail.com）' },
  { value: 'custom', label: '自定义 SMTP' },
];
const WEBHOOK_TYPES = [
  { value: 'auto', label: '自动识别（按 URL 域名）' },
  { value: 'dingtalk', label: '钉钉机器人' },
  { value: 'feishu', label: '飞书机器人' },
  { value: 'wecom', label: '企业微信机器人' },
  { value: 'serverchan', label: 'Server酱' },
  { value: 'generic', label: '通用 JSON Webhook' },
];

function applyResponse(res: { settings: PublicSettings; ai: { configured: boolean; model: string; mock: boolean }; firecrawlAvailable: boolean }) {
  settings.value = res.settings;
  aiStatus.value = res.ai;
  firecrawlAvailable.value = res.firecrawlAvailable;
  store.firecrawlAvailable = res.firecrawlAvailable;
}

function fillForms(s: PublicSettings) {
  aiForm.apiKey = '';
  aiForm.model = s.siliconflowModel;
  aiForm.baseUrl = s.siliconflowBaseUrl;
  firecrawlForm.apiKey = '';
  webhookForm.url = s.notifyWebhookUrl;
  webhookForm.type = s.notifyWebhookType;
  emailForm.enabled = s.notifyEmailEnabled;
  emailForm.provider = s.notifyEmailProvider;
  emailForm.user = s.notifyEmailUser;
  emailForm.pass = '';
  emailForm.to = s.notifyEmailTo;
  emailForm.host = s.notifyEmailHost;
  emailForm.port = s.notifyEmailPort;
}

async function load() {
  try {
    const res = await api.settings();
    applyResponse(res);
    fillForms(res.settings);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '加载设置失败');
  } finally {
    loading.value = false;
  }
}

async function saveAi() {
  if (!aiForm.model.trim() || !aiForm.baseUrl.trim()) {
    ElMessage.warning('请填写模型名称与接口地址');
    return;
  }
  saving.ai = true;
  try {
    const res = await api.updateSettings({
      siliconflowApiKey: aiForm.apiKey,
      siliconflowModel: aiForm.model.trim(),
      siliconflowBaseUrl: aiForm.baseUrl.trim(),
    });
    applyResponse(res);
    aiForm.apiKey = '';
    aiTest.value = null;
    ElMessage.success('AI 设置已保存');
    void store.loadOverview();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '保存失败');
  } finally {
    saving.ai = false;
  }
}

async function testAi() {
  aiTest.value = { ok: false, message: '正在连接硅基流动并请求模型响应…' };
  try {
    const res = await api.testAi();
    aiTest.value = res.ok
      ? { ok: true, message: `连接成功：${res.model} 回复「${(res.reply || '').trim()}」` }
      : { ok: false, message: res.error || '连接失败' };
  } catch (err) {
    aiTest.value = { ok: false, message: err instanceof Error ? err.message : '测试失败' };
  }
}

async function saveFirecrawl() {
  saving.firecrawl = true;
  try {
    const res = await api.updateSettings({ firecrawlApiKey: firecrawlForm.apiKey });
    applyResponse(res);
    firecrawlForm.apiKey = '';
    ElMessage.success(firecrawlForm.apiKey ? '已保存' : 'Firecrawl 设置已保存');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '保存失败');
  } finally {
    saving.firecrawl = false;
  }
}

async function saveWebhook() {
  saving.webhook = true;
  try {
    const res = await api.updateSettings({ notifyWebhookUrl: webhookForm.url.trim(), notifyWebhookType: webhookForm.type });
    applyResponse(res);
    webhookTest.value = null;
    ElMessage.success('Webhook 设置已保存');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '保存失败');
  } finally {
    saving.webhook = false;
  }
}

async function testWebhook() {
  if (!webhookForm.url.trim() && !settings.value?.notifyWebhookUrl) {
    ElMessage.warning('请先填写 Webhook 地址');
    return;
  }
  webhookTest.value = { ok: false, message: '正在发送测试消息…' };
  try {
    const res = await api.testWebhook({ url: webhookForm.url.trim() || undefined, type: webhookForm.type });
    webhookTest.value = res.ok
      ? { ok: true, message: `测试消息已发送（${res.channel}），请到对应群聊/服务中查看` }
      : { ok: false, message: res.error || '发送失败' };
  } catch (err) {
    webhookTest.value = { ok: false, message: err instanceof Error ? err.message : '测试失败' };
  }
}

async function saveEmail() {
  saving.email = true;
  try {
    const res = await api.updateSettings({
      notifyEmailEnabled: emailForm.enabled,
      notifyEmailProvider: emailForm.provider,
      notifyEmailUser: emailForm.user.trim(),
      notifyEmailPass: emailForm.pass,
      notifyEmailTo: emailForm.to.trim(),
      notifyEmailHost: emailForm.host.trim(),
      notifyEmailPort: emailForm.port,
    });
    applyResponse(res);
    emailForm.pass = '';
    emailTest.value = null;
    ElMessage.success('邮件设置已保存');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '保存失败');
  } finally {
    saving.email = false;
  }
}

async function testEmail() {
  if (!emailForm.user.trim() || !emailForm.to.trim()) {
    ElMessage.warning('请先填写发件邮箱与收件人');
    return;
  }
  emailTest.value = { ok: false, message: '正在通过 SMTP 发送测试邮件…' };
  try {
    const res = await api.testEmail({
      provider: emailForm.provider,
      user: emailForm.user.trim(),
      pass: emailForm.pass || undefined,
      to: emailForm.to.trim(),
      host: emailForm.host.trim(),
      port: emailForm.port,
    });
    emailTest.value = res.ok
      ? { ok: true, message: '测试邮件已发送，请检查收件箱（也可能在垃圾箱）' }
      : { ok: false, message: res.error || '发送失败' };
  } catch (err) {
    emailTest.value = { ok: false, message: err instanceof Error ? err.message : '测试失败' };
  }
}

async function toggleDesktop(value: string | number | boolean) {
  try {
    await store.setDesktopNotify(Boolean(value));
    ElMessage.success(value ? '已开启浏览器桌面通知' : '已关闭浏览器桌面通知');
  } catch (err) {
    ElMessage.warning(err instanceof Error ? err.message : '无法开启桌面通知');
  }
}

onMounted(() => {
  void load();
  if (!store.sources.length) void store.loadSources();
});
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">系统设置</h1>
        <p class="page-sub">配置 AI 真伪鉴别服务、MCP 数据源、Webhook 与邮箱通知通道。密钥仅保存在本地数据库并以掩码展示。</p>
      </div>
    </div>

    <div class="status-strip panel no-pad">
      <div class="status-item">
        <span class="glow-dot" :class="aiStatus?.configured ? '' : 'is-amber'"></span>
        <div>
          <span class="status-label">AI 鉴别服务</span>
          <span class="status-value">{{ aiStatus ? (aiStatus.mock ? '模拟模式' : aiStatus.configured ? aiStatus.model : '未配置') : '加载中…' }}</span>
        </div>
      </div>
      <div class="status-item">
        <span class="glow-dot" :class="firecrawlAvailable ? '' : 'is-off'"></span>
        <div>
          <span class="status-label">Firecrawl 全网搜索</span>
          <span class="status-value">{{ firecrawlAvailable ? '已启用' : '未配置（仅使用 Google 新闻搜索）' }}</span>
        </div>
      </div>
      <div class="status-item">
        <span class="glow-dot" :class="store.sseConnected ? '' : 'is-off'"></span>
        <div>
          <span class="status-label">实时通知通道</span>
          <span class="status-value">{{ store.sseConnected ? 'SSE 已连接' : '未连接' }}</span>
        </div>
      </div>
      <div class="status-item">
        <span class="glow-dot"></span>
        <div>
          <span class="status-label">MCP 热点源</span>
          <span class="status-value">{{ store.sources.length }} 个来源可用</span>
        </div>
      </div>
    </div>

    <div v-if="loading" class="panel"><el-skeleton :rows="6" animated /></div>

    <template v-else>
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title"><span class="bar"></span><el-icon><Key /></el-icon> AI 真伪鉴别（硅基流动）</div>
          <span class="panel-sub">OpenAI 兼容接口 · 逐条判断相关性与可信度</span>
        </div>
        <div class="form-grid">
          <el-form-item label="硅基流动 API Key">
            <el-input
              v-model="aiForm.apiKey"
              type="password"
              show-password
              autocomplete="off"
              :placeholder="settings?.siliconflowApiKeySet ? `已配置：${settings.siliconflowApiKeyMask}（留空保持不变）` : '请输入 sk- 开头的 API Key'"
            />
          </el-form-item>
          <el-form-item label="模型">
            <el-select v-model="aiForm.model" filterable allow-create default-first-option placeholder="选择或输入模型 ID" style="width: 100%">
              <el-option v-for="m in MODEL_OPTIONS" :key="m" :label="m" :value="m" />
            </el-select>
          </el-form-item>
          <el-form-item label="接口地址（Base URL）">
            <el-input v-model="aiForm.baseUrl" placeholder="https://api.siliconflow.cn/v1" />
          </el-form-item>
        </div>
        <div class="hint-line">
          默认模型 Qwen/Qwen2.5-7B-Instruct 响应较快；Qwen3 系列带思考过程会更慢。在 <a href="https://cloud.siliconflow.cn/account/ak" target="_blank" rel="noopener noreferrer" class="link">硅基流动控制台</a> 获取 API Key。保存后再点击「测试连接」。
        </div>
        <div v-if="aiTest" class="test-result" :class="aiTest.ok ? 'ok' : 'fail'">
          <el-icon v-if="aiTest.ok"><CircleCheck /></el-icon>
          <el-icon v-else><WarningFilled /></el-icon>
          <span>{{ aiTest.message }}</span>
        </div>
        <div class="panel-actions">
          <el-button type="primary" :loading="saving.ai" @click="saveAi">保存 AI 设置</el-button>
          <el-button :loading="aiTest?.message === '正在连接硅基流动并请求模型响应…'" @click="testAi">测试连接</el-button>
        </div>
      </section>

      <div class="grid-2">
        <section class="panel">
          <div class="panel-head">
            <div class="panel-title"><span class="bar"></span><el-icon><Connection /></el-icon> MCP 数据源</div>
            <span class="panel-sub mono">STDIO MCP</span>
          </div>
          <div class="mcp-status">
            <span class="chip chip-accent">hotpulse-hotspot</span>
            <span class="text-dim" style="font-size: 12.5px">内置热点源 MCP 服务：提供热搜榜单、游戏/科技资讯与关键词新闻搜索</span>
          </div>
          <div class="source-tags">
            <span v-for="s in store.sources" :key="s.id" class="chip" :title="s.description">{{ s.name }}</span>
          </div>
          <el-form-item label="Firecrawl API Key（可选，用于全网搜索补充）" style="margin-top: 14px">
            <el-input
              v-model="firecrawlForm.apiKey"
              type="password"
              show-password
              autocomplete="off"
              :placeholder="settings?.firecrawlApiKeySet ? `已配置：${settings?.firecrawlApiKeyMask}（留空保持不变）` : '未配置时仅使用 Google 新闻搜索'"
            />
          </el-form-item>
          <div class="panel-actions">
            <el-button type="primary" plain :loading="saving.firecrawl" @click="saveFirecrawl">保存数据源设置</el-button>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div class="panel-title"><span class="bar"></span><el-icon><Promotion /></el-icon> Webhook 通知</div>
            <span class="panel-sub">钉钉 / 飞书 / 企业微信 / Server酱 / 通用</span>
          </div>
          <el-form-item label="Webhook 地址">
            <el-input v-model="webhookForm.url" placeholder="粘贴机器人 Webhook 地址" clearable />
          </el-form-item>
          <el-form-item label="消息格式">
            <el-select v-model="webhookForm.type" style="width: 100%">
              <el-option v-for="t in WEBHOOK_TYPES" :key="t.value" :label="t.label" :value="t.value" />
            </el-select>
          </el-form-item>
          <div class="hint-line">默认按 URL 域名自动识别平台并组装对应消息格式；通用 JSON Webhook 会 POST title / body / level / url 字段。</div>
          <div v-if="webhookTest" class="test-result" :class="webhookTest.ok ? 'ok' : 'fail'">
            <el-icon v-if="webhookTest.ok"><CircleCheck /></el-icon>
            <el-icon v-else><WarningFilled /></el-icon>
            <span>{{ webhookTest.message }}</span>
          </div>
          <div class="panel-actions">
            <el-button type="primary" :loading="saving.webhook" @click="saveWebhook">保存 Webhook</el-button>
            <el-button @click="testWebhook">发送测试</el-button>
          </div>
        </section>
      </div>

      <section class="panel">
        <div class="panel-head">
          <div class="panel-title"><span class="bar"></span><el-icon><Message /></el-icon> 邮件通知</div>
          <el-switch v-model="emailForm.enabled" active-text="启用邮件通知" />
        </div>
        <div class="form-grid three">
          <el-form-item label="邮箱类型">
            <el-select v-model="emailForm.provider" style="width: 100%">
              <el-option v-for="p in PROVIDER_OPTIONS" :key="p.value" :label="p.label" :value="p.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="发件邮箱账号">
            <el-input v-model="emailForm.user" placeholder="例如：yourname@qq.com" autocomplete="off" />
          </el-form-item>
          <el-form-item label="授权码 / 应用专用密码">
            <el-input
              v-model="emailForm.pass"
              type="password"
              show-password
              autocomplete="off"
              :placeholder="settings?.notifyEmailPassSet ? '已配置（留空保持不变）' : 'QQ/163 使用授权码；Gmail 使用应用专用密码'"
            />
          </el-form-item>
          <el-form-item label="收件人（多个用逗号分隔）">
            <el-input v-model="emailForm.to" placeholder="例如：you@qq.com, other@163.com" />
          </el-form-item>
          <template v-if="emailForm.provider === 'custom'">
            <el-form-item label="SMTP 服务器">
              <el-input v-model="emailForm.host" placeholder="smtp.example.com" />
            </el-form-item>
            <el-form-item label="SMTP 端口">
              <el-input v-model.number="emailForm.port" type="number" placeholder="465" />
            </el-form-item>
          </template>
        </div>
        <div class="hint-line">
          支持 QQ 邮箱、网易 163 邮箱与 Gmail：QQ / 163 需在邮箱设置中开启 SMTP 并使用授权码，Gmail 需开启两步验证并使用应用专用密码。
        </div>
        <div v-if="emailTest" class="test-result" :class="emailTest.ok ? 'ok' : 'fail'">
          <el-icon v-if="emailTest.ok"><CircleCheck /></el-icon>
          <el-icon v-else><WarningFilled /></el-icon>
          <span>{{ emailTest.message }}</span>
        </div>
        <div class="panel-actions">
          <el-button type="primary" :loading="saving.email" @click="saveEmail">保存邮件设置</el-button>
          <el-button @click="testEmail">发送测试邮件</el-button>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div class="panel-title"><span class="bar"></span><el-icon><Bell /></el-icon> 浏览器桌面通知</div>
        </div>
        <div class="desktop-line">
          <el-switch
            :model-value="store.desktopNotify"
            :disabled="!store.desktopSupported"
            @change="toggleDesktop"
          />
          <span class="text-dim" style="font-size: 13px">
            {{ store.desktopSupported ? '开启后，页面在后台时也能弹出系统桌面通知（需要授权浏览器通知权限）' : '当前浏览器不支持桌面通知' }}
          </span>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.status-strip {
  display: flex;
  flex-wrap: wrap;
}
.status-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 20px;
  border-right: 1px solid var(--border);
  flex: 1;
  min-width: 210px;
}
.status-label {
  display: block;
  font-size: 11px;
  color: var(--text-mute);
}
.status-value {
  display: block;
  font-size: 13px;
  color: var(--text);
  word-break: break-all;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.form-grid.three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.hint-line {
  font-size: 12px;
  color: var(--text-mute);
  line-height: 1.6;
  margin: 2px 0 12px;
}
.link {
  color: var(--cyan);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.panel-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.test-result {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  line-height: 1.5;
  margin-bottom: 12px;
  word-break: break-word;
}
.test-result.ok {
  color: #bbf7d0;
  background: var(--accent-soft);
  border: 1px solid rgba(34, 197, 94, 0.3);
}
.test-result.fail {
  color: #fecaca;
  background: var(--red-soft);
  border: 1px solid rgba(248, 113, 113, 0.3);
}
.mcp-status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.source-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.desktop-line {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
@media (max-width: 900px) {
  .form-grid,
  .form-grid.three {
    grid-template-columns: 1fr;
  }
}
</style>
