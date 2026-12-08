import { Service } from '@angular/core';
import { generateClient } from 'aws-amplify/api';

/** A GraphQL error with the AppSync errorType, so the UI can react (e.g. retry on Unavailable). */
export class ApiError extends Error {
  constructor(readonly type: string, message: string) {
    super(message);
  }
}

/** Thin wrapper around the Amplify GraphQL client. Every call sends the Cognito token (userPool mode). */
@Service()
export class ApiService {
  private readonly client = generateClient();

  async query<TData>(query: string, variables?: Record<string, unknown>): Promise<TData> {
    try {
      // Plain query strings (no codegen), so Amplify cannot infer types; we cast the result ourselves
      const res = (await this.client.graphql({ query, variables: variables as never })) as { data: TData };
      return res.data;
    } catch (err) {
      // Amplify rejects with { errors: [{ errorType, message }] } when AppSync returns errors
      const first = (err as { errors?: { errorType?: string; message?: string }[] }).errors?.[0];
      throw new ApiError(first?.errorType ?? 'NetworkError', first?.message ?? 'Request failed');
    }
  }

  /**
   * Opens a GraphQL subscription over WebSocket. Returns a function that closes it.
   * AppSync pushes an event each time the linked mutation succeeds.
   */
  subscribe<TData>(query: string, onData: (data: TData) => void, onError: (err: ApiError) => void): () => void {
    // Subscription queries make Amplify return an Observable; without codegen we cast it ourselves
    const observable = this.client.graphql({ query }) as unknown as {
      subscribe(handlers: { next: (msg: { data: TData }) => void; error: (err: unknown) => void }): {
        unsubscribe(): void;
      };
    };
    const sub = observable.subscribe({
      next: ({ data }) => onData(data),
      error: (err) => {
        const first = (err as { errors?: { errorType?: string; message?: string }[] }).errors?.[0];
        onError(new ApiError(first?.errorType ?? 'NetworkError', first?.message ?? 'Subscription failed'));
      },
    });
    return () => sub.unsubscribe();
  }
}