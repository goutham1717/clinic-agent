import { GraphQLClient } from 'graphql-request';
import { config } from 'dotenv';
import { AsyncLocalStorage } from 'async_hooks';

config();

const GRAPHQL_ENDPOINT = process.env.GRAPHQL_ENDPOINT || 'http://localhost:3000/graphql';
const GRAPHQL_TOKEN = process.env.GRAPHQL_TOKEN || '';
const GRAPHQL_REFRESH_TOKEN = process.env.GRAPHQL_REFRESH_TOKEN || '';
const GRAPHQL_COOKIE = process.env.GRAPHQL_COOKIE || '';

type AuthContext = {
  authorization?: string;
  cookie?: string;
};

const authStorage = new AsyncLocalStorage<AuthContext>();

function buildCookieHeader(): string | undefined {
  if (GRAPHQL_COOKIE && GRAPHQL_COOKIE.trim()) {
    return GRAPHQL_COOKIE.trim();
  }

  const cookies: string[] = [];

  if (GRAPHQL_TOKEN) {
    cookies.push(`access_token=${GRAPHQL_TOKEN}`);
  }

  if (GRAPHQL_REFRESH_TOKEN) {
    cookies.push(`refresh_token=${GRAPHQL_REFRESH_TOKEN}`);
  }

  if (cookies.length === 0) {
    return undefined;
  }

  return cookies.join('; ');
}

console.log("[GraphQL] Endpoint:", GRAPHQL_ENDPOINT);
console.log("[GraphQL] GRAPHQL_TOKEN present:", Boolean(GRAPHQL_TOKEN));
console.log("[GraphQL] GRAPHQL_REFRESH_TOKEN present:", Boolean(GRAPHQL_REFRESH_TOKEN));
console.log("[GraphQL] GRAPHQL_COOKIE present:", Boolean(GRAPHQL_COOKIE));

const defaultCookieHeader = buildCookieHeader();
if (defaultCookieHeader) {
  console.log("[GraphQL] Default cookie header:", defaultCookieHeader);
} else {
  console.warn("[GraphQL] No default cookie header configured.");
}

export function getAuthToken(): string {
  return GRAPHQL_TOKEN;
}

export function runWithAuthContext<T>(auth: AuthContext, fn: () => T): T {
  return authStorage.run(auth, fn);
}

export function getCurrentAuthContext(): AuthContext | undefined {
  return authStorage.getStore();
}

export async function executeQuery<T>(
  query: string,
  variables?: Record<string, any>
): Promise<T> {
  const context = authStorage.getStore();

  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };

  if (GRAPHQL_TOKEN) {
    headers.authorization = `Bearer ${GRAPHQL_TOKEN}`;
  }

  if (defaultCookieHeader) {
    headers.cookie = defaultCookieHeader;
  }

  if (context?.authorization) {
    headers.authorization = context.authorization;
  }

  if (context?.cookie) {
    headers.cookie = context.cookie;
  }

  console.log("[GraphQL] executeQuery headers:", headers);

  const client = new GraphQLClient(GRAPHQL_ENDPOINT, { headers });

  try {
    const data = await client.request<T>(query, variables);
    return data;
  } catch (error) {
    console.error('GraphQL Error:', error);
    throw error;
  }
}

