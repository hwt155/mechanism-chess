/**
 * 将 public 下的静态资源路径转为跟随 Vite `base` 的相对路径。
 * 本地开发 / 单测 BASE_URL='/' 时产出 '/assets/...'（与既有断言一致）；
 * 构建（base: './'）时产出 './assets/...'，兼容 GitHub Pages 项目站点等子路径部署。
 */
export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}
