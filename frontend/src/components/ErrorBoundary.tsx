import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  label?: string;
}
interface State {
  hasError: boolean;
  message?: string;
}

/** Phase 7: an error in one widget must not blank the whole dashboard. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', this.props.label ?? 'widget', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="error-fallback">
          <strong>{this.props.label ?? 'Widget'} failed to render.</strong>
          <div style={{ marginTop: 6 }}>{this.state.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}
