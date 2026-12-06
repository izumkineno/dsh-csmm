/** UI 日志实例：JSON 行写入浏览器控制台。 */

import { createLogger } from '../../../shared/lib/logger'

export const uiLogger = createLogger({
  service: 'dsh-csmm-ui',
  sink: (line) => {
    console.error(line)
  },
})
