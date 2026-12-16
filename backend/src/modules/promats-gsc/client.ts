import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { GoogleAuth } from 'google-auth-library';

const inspectionEndpoint = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const scope = 'https://www.googleapis.com/auth/webmasters.readonly';
const allowedProperties = new Set(['sc-domain:promats.com.tr', 'https://promats.com.tr/']);
const maxResponseBytes = 4 * 1024 * 1024;
const bridgeConfig = () => process.env.PROMATS_GSC_SSH_CONFIG?.trim() ?? '';
const property = () => process.env.PROMATS_GSC_PROPERTY?.trim() ?? '';
const credentialsPath = () => process.env.PROMATS_GSC_CREDENTIALS_FILE?.trim();

export type IndexStatus = {
  verdict?: string;
  inspectionResultLink?: string;
  coverageState?: string;
  indexingState?: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
  userCanonical?: string;
};

export type SearchRow = { keys?: string[]; clicks: number; impressions: number; position: number };
type SearchQuery = { startDate: string; endDate: string; dimension: 'date' | 'page' | 'query'; rowLimit: number };
type BridgeRequest =
  | { action: 'inspect'; inspectionUrl: string }
  | { action: 'analytics'; queries: SearchQuery[] };

export function promatsGscConfigured() {
  return isAbsolute(bridgeConfig()) || (allowedProperties.has(property()) && Boolean(credentialsPath()));
}

class GscBridgeError extends Error {
  constructor(status?: number) {
    super('promats_gsc_bridge_failed');
    this.response = { status };
  }

  readonly response: { status?: number };
}

async function throughBridge<T>(request: BridgeRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const ssh = spawn('/usr/bin/ssh', ['-T', '-F', bridgeConfig(), 'promats-search-console'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 30_000,
    });
    const output: Buffer[] = [];
    let bytes = 0;
    ssh.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxResponseBytes) {
        ssh.kill();
        reject(new GscBridgeError());
        return;
      }
      output.push(chunk);
    });
    ssh.on('error', () => reject(new GscBridgeError()));
    ssh.stdin.on('error', () => reject(new GscBridgeError()));
    ssh.on('close', (code) => {
      try {
        const result = JSON.parse(Buffer.concat(output).toString('utf8')) as { data?: T; status?: number };
        if (code !== 0 || result.data == null) reject(new GscBridgeError(result.status));
        else resolve(result.data);
      } catch {
        reject(new GscBridgeError());
      }
    });
    ssh.stdin.end(JSON.stringify(request));
  });
}

async function directClient() {
  const site = property();
  const keyFilename = credentialsPath();
  if (!allowedProperties.has(site) || !keyFilename) throw new Error('growth_gsc_not_configured');
  return { site, client: await new GoogleAuth({ keyFilename, scopes: [scope] }).getClient() };
}

export async function inspectPromatsUrl(inspectionUrl: string) {
  if (isAbsolute(bridgeConfig())) return throughBridge<IndexStatus>({ action: 'inspect', inspectionUrl });

  const { site, client } = await directClient();
  const result = await client.request<{ inspectionResult?: { indexStatusResult?: IndexStatus; inspectionResultLink?: string } }>({
    url: inspectionEndpoint, method: 'POST', timeout: 12000, data: { inspectionUrl, siteUrl: site, languageCode: 'tr-TR' },
  });
  const inspection = result.data.inspectionResult;
  return inspection?.indexStatusResult && {
    ...inspection.indexStatusResult, inspectionResultLink: inspection.inspectionResultLink,
  };
}

export async function queryPromatsSearchAnalytics(queries: SearchQuery[]) {
  if (isAbsolute(bridgeConfig())) return throughBridge<SearchRow[][]>({ action: 'analytics', queries });

  const { site, client } = await directClient();
  const url = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query';
  return Promise.all(queries.map(async ({ startDate, endDate, dimension, rowLimit }) => {
    const response = await client.request<{ rows?: SearchRow[] }>({
      url, method: 'POST', timeout: 15000, data: { startDate, endDate, dimensions: [dimension], dataState: 'final', rowLimit },
    });
    return response.data.rows ?? [];
  }));
}
