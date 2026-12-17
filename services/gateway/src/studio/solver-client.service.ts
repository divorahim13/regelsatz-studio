import { BadGatewayException, Injectable } from '@nestjs/common';

@Injectable()
export class SolverClientService {
  private readonly baseUrl = (process.env.SOLVER_URL ?? 'http://127.0.0.1:8100').replace(/\/+$/, '');

  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(3000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async optimize<T>(payload: Record<string, unknown>): Promise<T> {
    return this.postJson<T>('/api/v1/solver/optimize', payload);
  }

  async planAgent<T>(payload: Record<string, unknown>): Promise<T> {
    return this.postJson<T>('/api/v1/agent/plan', payload);
  }

  async exportText(path: '/api/v1/export/idml' | '/api/v1/export/json', payload: Record<string, unknown>): Promise<string> {
    const res = await this.rawPost(path, payload);
    return res.text();
  }

  async exportPdf(payload: Record<string, unknown>): Promise<Buffer> {
    const res = await this.rawPost('/api/v1/export/pdf', payload);
    const arrBuf = await res.arrayBuffer();
    return Buffer.from(arrBuf);
  }

  private async postJson<T>(path: string, payload: Record<string, unknown>): Promise<T> {
    const res = await this.rawPost(path, payload);
    return (await res.json()) as T;
  }

  private async rawPost(path: string, payload: Record<string, unknown>): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new BadGatewayException('FastAPI DTP-Solver-Dienst ist derzeit nicht erreichbar.');
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new BadGatewayException(
        `FastAPI DTP-Solver antwortete mit Status ${res.status}: ${detail.slice(0, 240)}`,
      );
    }
    return res;
  }
}
