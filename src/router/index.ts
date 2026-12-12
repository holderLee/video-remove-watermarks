import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

/** 挂在 /videoRemoveWatermarks；Vite base 仍为 /videoRemoveWatermarks/（静态资源） */
export const ROUTER_PREFIX =
  String(import.meta.env.BASE_URL || '/') === '/'
    ? ''
    : String(import.meta.env.BASE_URL).replace(/^\/|\/$/g, '')

export function withPrefix(path: string): string {
  const normalizedPrefix = ROUTER_PREFIX.replace(/^\/|\/$/g, '')
  if (!normalizedPrefix) return path
  return `/${normalizedPrefix}${path.startsWith('/') ? path : `/${path}`}`
}

const HOME_PATH = withPrefix('') || '/'

const routes: RouteRecordRaw[] = [
  {
    path: HOME_PATH,
    children: [
      {
        path: '',
        name: 'home',
        component: () => import('@/views/HomeView.vue'),
      },
      {
        path: 'edit',
        name: 'edit',
        component: () => import('@/views/EditView.vue'),
      },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ left: 0, top: 0 }),
})

router.beforeEach((to, _from, next) => {
  if (to.path !== '/' && to.path.endsWith('/')) {
    const { query, hash } = to
    const nextPath = to.path.replace(/\/+$/, '')
    next({ path: nextPath, query, hash, replace: true })
    return
  }
  next()
})

export default router
