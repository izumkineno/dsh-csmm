/** 浏览器传输层日志实例：JSON 行写入控制台。 */

import { createLogger } from '../shared/lib/logger'

export const clientLogger = createLogger({
  service: 'dsh-csmm-client',
  sink: (line) => {
    console.error(line)
  },
})
