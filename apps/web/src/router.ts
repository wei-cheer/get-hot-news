import { createRouter, createWebHistory } from 'vue-router';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'dashboard', component: () => import('./views/DashboardView.vue'), meta: { title: '雷达总览' } },
    { path: '/monitors', name: 'monitors', component: () => import('./views/MonitorsView.vue'), meta: { title: '关键词监控' } },
    { path: '/schedules', name: 'schedules', component: () => import('./views/SchedulesView.vue'), meta: { title: '定时任务' } },
    { path: '/discover', name: 'discover', component: () => import('./views/DiscoverView.vue'), meta: { title: '热点发现' } },
    { path: '/notifications', name: 'notifications', component: () => import('./views/NotificationsView.vue'), meta: { title: '通知中心' } },
    { path: '/settings', name: 'settings', component: () => import('./views/SettingsView.vue'), meta: { title: '系统设置' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
});

router.afterEach((to) => {
  const title = (to.meta.title as string) || '';
  document.title = title ? `${title} · HotPulse 热点雷达` : 'HotPulse 热点雷达';
});
