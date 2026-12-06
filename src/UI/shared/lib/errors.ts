/** UI 侧统一复用共享错误格式化；保留旧导入路径。 */

export {
  AppError,
  errorCode,
  formatHostError,
  issueHttpStatus,
  issueMessage,
  toAppError,
} from '../../../shared/lib/errors'
export type { AppErrorOptions } from '../../../shared/lib/errors'
