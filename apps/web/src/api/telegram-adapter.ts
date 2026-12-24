import type { EndpointInput, EndpointName, EndpointResult, EndpointTransport } from './contracts.js';
import { createEndpointClientError, normalizeEndpointError } from './errors.js';

export interface TelegramEndpointErrorShape {
  message?: unknown;
  type?: unknown;
  parameters?: unknown;
}

export interface TelegramServerlessSurface {
  call(
    endpointName: string,
    input: object,
    callback: (error: TelegramEndpointErrorShape | null, result?: unknown) => void,
  ): void;
}

interface TelegramWebAppSurface {
  Serverless?: TelegramServerlessSurface;
}

function getTelegramServerless(): TelegramServerlessSurface | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { Telegram?: { WebApp?: TelegramWebAppSurface } }).Telegram?.WebApp
    ?.Serverless;
}

export function createTelegramAdapter(
  getServerless: () => TelegramServerlessSurface | undefined = getTelegramServerless,
): EndpointTransport {
  return {
    call<Name extends EndpointName>(
      endpointName: Name,
      input: EndpointInput<Name>,
    ): Promise<EndpointResult<Name>> {
      const serverless = getServerless();
      if (!serverless || typeof serverless.call !== 'function') {
        return Promise.reject(
          createEndpointClientError(
            'platform',
            'Telegram Mini App API is unavailable. Open GOALY AI inside Telegram or select mock mode for local development.',
            { type: 'TELEGRAM_SDK_UNAVAILABLE' },
          ),
        );
      }

      return new Promise((resolve, reject) => {
        try {
          serverless.call(endpointName, input, (error, result) => {
            if (error) {
              reject(normalizeEndpointError(error));
              return;
            }
            resolve(result as EndpointResult<Name>);
          });
        } catch (error) {
          reject(normalizeEndpointError(error));
        }
      });
    },
  };
}
