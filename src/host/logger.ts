/** 宿主日志实例：JSON 行写入 stderr。 */

import { createLogger } from '../shared/lib/logger'

export const hostLogger = createLogger({
  service: 'dsh-csmm-host',
  sink: (line) => {
    process.stderr.write(line + '\n')
  },
})
