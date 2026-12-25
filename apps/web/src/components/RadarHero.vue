<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { Aim, Compass, Lightning, Search } from '@element-plus/icons-vue';

const props = withDefaults(
  defineProps<{
    itemsToday?: number;
    credibleToday?: number;
    monitorsEnabled?: number;
    schedulesEnabled?: number;
    unread?: number;
    keywords?: string[];
    scanning?: boolean;
  }>(),
  {
    itemsToday: 0,
    credibleToday: 0,
    monitorsEnabled: 0,
    schedulesEnabled: 0,
    unread: 0,
    keywords: () => [],
    scanning: true,
  },
);

const router = useRouter();

const blips = computed(() => {
  const list = props.keywords.slice(0, 7);
  return list.map((keyword, index) => {
    const angle = (index * 360) / Math.max(list.length, 1) - 90 + (index % 2 === 0 ? 12 : -12);
    const radius = 24 + (index % 3) * 13;
    const rad = (angle * Math.PI) / 180;
    return {
      keyword,
      left: `${50 + Math.cos(rad) * radius}%`,
      top: `${50 + Math.sin(rad) * radius}%`,
      delay: `${(index * 0.45).toFixed(2)}s`,
    };
  });
});
</script>

<template>
  <section class="radar-hero">
    <div class="radar-visual" aria-hidden="true">
      <div class="radar-disc">
        <span class="ring ring-1"></span>
        <span class="ring ring-2"></span>
        <span class="ring ring-3"></span>
        <span class="ring ring-4"></span>
        <span class="cross cross-h"></span>
        <span class="cross cross-v"></span>
        <span class="sweep" :class="{ paused: !scanning }"></span>
        <span class="center-dot"></span>
        <span
          v-for="blip in blips"
          :key="blip.keyword"
          class="blip"
          :style="{ left: blip.left, top: blip.top, animationDelay: blip.delay }"
          :title="`监控关键词：${blip.keyword}`"
        >
          <span class="blip-dot"></span>
          <span class="blip-label">{{ blip.keyword }}</span>
        </span>
      </div>
      <div class="radar-caption mono">
        <span class="glow-dot" :class="scanning ? '' : 'is-off'"></span>
        {{ scanning ? 'RADAR SCANNING · LIVE' : 'RADAR STANDBY' }}
      </div>
    </div>

    <div class="radar-copy">
      <div class="eyebrow mono">HOTPULSE · SIGNAL INTELLIGENCE</div>
      <h2 class="headline">让热点在发生的第一时间<br />被雷达捕获并核实</h2>
      <p class="lede">
        MCP 实时采集微博、百度、头条、B站、游戏媒体与全网新闻，硅基流动大模型逐条判断相关性与真伪，
        只把可信的热点通过站内、Webhook 与邮箱推送到你面前。
      </p>

      <div class="hero-stats">
        <div class="hero-stat">
          <span class="hero-stat-value mono">{{ itemsToday }}</span>
          <span class="hero-stat-label">今日采集</span>
        </div>
        <div class="hero-stat is-accent">
          <span class="hero-stat-value mono">{{ credibleToday }}</span>
          <span class="hero-stat-label">今日可信热点</span>
        </div>
        <div class="hero-stat">
          <span class="hero-stat-value mono">{{ monitorsEnabled }}</span>
          <span class="hero-stat-label">活跃监控</span>
        </div>
        <div class="hero-stat">
          <span class="hero-stat-value mono">{{ schedulesEnabled }}</span>
          <span class="hero-stat-label">定时任务</span>
        </div>
        <div class="hero-stat" :class="{ 'is-amber': unread > 0 }">
          <span class="hero-stat-value mono">{{ unread }}</span>
          <span class="hero-stat-label">未读提醒</span>
        </div>
      </div>

      <div v-if="keywords.length" class="hero-keywords">
        <span class="hero-keywords-label"><el-icon><Aim /></el-icon> 正在锁定</span>
        <span v-for="k in keywords.slice(0, 8)" :key="k" class="chip chip-accent">{{ k }}</span>
        <span v-if="keywords.length > 8" class="text-mute">+{{ keywords.length - 8 }}</span>
      </div>

      <div class="hero-actions">
        <el-button type="primary" size="large" @click="router.push('/discover')">
          <el-icon><Search /></el-icon><span style="margin-left: 6px">立即搜索热点</span>
        </el-button>
        <el-button size="large" @click="router.push('/monitors')">
          <el-icon><Lightning /></el-icon><span style="margin-left: 6px">管理关键词监控</span>
        </el-button>
        <el-button size="large" text @click="router.push('/schedules')">
          <el-icon><Compass /></el-icon><span style="margin-left: 6px">定时任务</span>
        </el-button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.radar-hero {
  display: grid;
  grid-template-columns: minmax(280px, 380px) minmax(0, 1fr);
  gap: 28px;
  align-items: center;
  padding: 26px 28px;
  border-radius: 20px;
  border: 1px solid var(--border);
  background:
    radial-gradient(720px 360px at 12% 35%, rgba(34, 197, 94, 0.14), transparent 65%),
    radial-gradient(620px 320px at 95% 0%, rgba(56, 189, 248, 0.1), transparent 60%),
    linear-gradient(155deg, rgba(22, 34, 60, 0.94), rgba(9, 15, 28, 0.96));
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.45);
  overflow: hidden;
  position: relative;
}

.radar-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(0deg, rgba(148, 163, 184, 0.035) 0 1px, transparent 1px 4px);
  pointer-events: none;
  opacity: 0.5;
}

.radar-visual {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  position: relative;
}

.radar-disc {
  position: relative;
  width: min(300px, 72vw);
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(circle at 50% 50%, rgba(34, 197, 94, 0.12), rgba(7, 12, 22, 0.6) 62%, rgba(7, 12, 22, 0.9) 100%);
  border: 1px solid rgba(34, 197, 94, 0.28);
  box-shadow: inset 0 0 46px rgba(34, 197, 94, 0.12), 0 0 44px rgba(34, 197, 94, 0.1);
  overflow: hidden;
}

.ring {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1px solid rgba(34, 197, 94, 0.22);
}
.ring-1 { width: 25%; height: 25%; }
.ring-2 { width: 50%; height: 50%; }
.ring-3 { width: 75%; height: 75%; }
.ring-4 { width: 99%; height: 99%; border-color: rgba(34, 197, 94, 0.1); }

.cross {
  position: absolute;
  background: rgba(34, 197, 94, 0.16);
}
.cross-h { left: 0; right: 0; top: 50%; height: 1px; }
.cross-v { top: 0; bottom: 0; left: 50%; width: 1px; }

.sweep {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(from 0deg, rgba(34, 197, 94, 0.42), rgba(34, 197, 94, 0.12) 38deg, transparent 78deg);
  animation: radar-rotate 4.2s linear infinite;
  transform-origin: center;
}
.sweep.paused {
  animation-play-state: paused;
  opacity: 0.45;
}

.center-dot {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 16px rgba(34, 197, 94, 0.95);
}

.blip {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  gap: 5px;
  animation: blip-float 3.6s ease-in-out infinite;
  z-index: 2;
}
.blip-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #4ade80;
  box-shadow: 0 0 10px rgba(74, 222, 128, 0.95);
  animation: blip-ping 1.8s ease-out infinite;
  flex: none;
}
.blip-label {
  font-size: 11px;
  font-family: var(--font-mono);
  color: #d1fae5;
  background: rgba(6, 18, 14, 0.82);
  border: 1px solid rgba(34, 197, 94, 0.32);
  border-radius: 6px;
  padding: 1px 6px;
  white-space: nowrap;
  max-width: 108px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.radar-caption {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  letter-spacing: 0.14em;
  color: var(--text-dim);
}

.radar-copy {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.eyebrow {
  font-size: 11.5px;
  letter-spacing: 0.18em;
  color: #4ade80;
}

.headline {
  margin: 0;
  font-size: clamp(22px, 2.6vw, 32px);
  line-height: 1.28;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #f8fafc;
}

.lede {
  margin: 0;
  font-size: 13.5px;
  color: var(--text-dim);
  max-width: 620px;
  line-height: 1.65;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin-top: 4px;
}

.hero-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(36, 50, 77, 0.9);
  background: rgba(10, 17, 31, 0.6);
}
.hero-stat.is-accent {
  border-color: rgba(34, 197, 94, 0.4);
  background: rgba(34, 197, 94, 0.08);
}
.hero-stat.is-amber {
  border-color: rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.08);
}
.hero-stat-value {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--text);
}
.hero-stat.is-accent .hero-stat-value {
  color: #4ade80;
}
.hero-stat.is-amber .hero-stat-value {
  color: #fbbf24;
}
.hero-stat-label {
  font-size: 11px;
  color: var(--text-mute);
  white-space: nowrap;
}

.hero-keywords {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.hero-keywords-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-dim);
}

.hero-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 6px;
}

@keyframes radar-rotate {
  to {
    transform: rotate(360deg);
  }
}
@keyframes blip-ping {
  0% {
    box-shadow: 0 0 0 0 rgba(74, 222, 128, 0.6);
  }
  70% {
    box-shadow: 0 0 0 9px rgba(74, 222, 128, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(74, 222, 128, 0);
  }
}
@keyframes blip-float {
  0%,
  100% {
    transform: translate(-50%, -50%);
  }
  50% {
    transform: translate(-50%, -56%);
  }
}

@media (max-width: 1100px) {
  .radar-hero {
    grid-template-columns: 1fr;
    padding: 22px 20px;
  }
  .radar-visual {
    order: 2;
  }
  .radar-copy {
    order: 1;
  }
  .hero-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .hero-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .radar-hero {
    padding: 18px 14px;
  }
  .blip-label {
    max-width: 78px;
  }
}
</style>
