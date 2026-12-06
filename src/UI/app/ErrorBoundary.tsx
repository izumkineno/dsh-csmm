/** 列级错误边界，隔离单列渲染失败。 */

import { Button, Result } from 'antd'
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  title?: string
  children: ReactNode
}

interface State {
  error: unknown
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 列级错误边界：单列渲染失败不拖垮整个面板。 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('面板区域渲染失败', error, info.componentStack)
  }

  private reset = (): void => {
    this.setState({ error: null })
  }

  render(): ReactNode {
    if (this.state.error === null) return this.props.children
    return (
      <Result
        status="error"
        title={this.props.title ?? '这一列渲染出错了'}
        subTitle={messageOf(this.state.error) || '未知错误'}
        extra={
          <Button onClick={this.reset} type="primary">
            重试
          </Button>
        }
      />
    )
  }
}
