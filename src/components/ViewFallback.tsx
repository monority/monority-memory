import React from 'react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Grid } from '@monority/ui/grid';
import { Skeleton } from '@monority/ui/skeleton';
import { Stack } from '@monority/ui/stack';

interface ViewFallbackProps {
  variant?: 'workspace' | 'landing';
}

export const ViewFallback: React.FC<ViewFallbackProps> = () => {
  return (
    <Stack gap="md" aria-busy="true" aria-label="Chargement de la vue">
      <Stack direction="horizontal" align="center" justify="between" gap="md">
        <Stack gap="xs">
          <Skeleton size="lg" width={200} />
          <Skeleton size="sm" width={300} />
        </Stack>
        <Skeleton size="lg" width={120} />
      </Stack>
      <Grid columns={2} gap="md">
        <Card padding="lg" variant="default">
          <Skeleton lines={3} />
        </Card>
        <Card padding="lg" variant="default">
          <Skeleton lines={3} />
        </Card>
      </Grid>
      <Card padding="lg" variant="default">
        <Skeleton lines={4} />
      </Card>
    </Stack>
  );
};

interface ErrorBoundaryProps {
  resetKey: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ViewErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Une erreur est survenue lors du chargement de cette vue.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <Callout
          tone="danger"
          variant="surface"
          title="Impossible de charger cette vue"
          description={this.state.message}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Réessayer
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}
