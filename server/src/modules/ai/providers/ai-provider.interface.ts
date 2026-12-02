import { AITaskParseInput, RawGeminiOutput } from "../ai.types";
import { AIUsageMetrics } from "../../telemetry/telemetry.types";

export interface ProviderCallOptions {
  modelId?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  systemInstruction?: string;
  onUsage?: (usage: AIUsageMetrics) => void;
}

export interface EmbeddingCallOptions {
  modelId?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  taskType?: string;
  outputDimensionality?: number;
  onUsage?: (usage: AIUsageMetrics) => void;
}

export interface IAIProvider {
  /**
   * Whether the remote provider is configured with valid credentials and enabled
   */
  isConfigured(): boolean;

  /**
   * Whether the remote provider is configured for embedding generation
   */
  isEmbeddingConfigured?(): boolean;

  /**
   * Generates structured task output from the interpolated prompt
   */
  generateTaskSuggestion(
    input: AITaskParseInput,
    prompt: string,
    options?: ProviderCallOptions
  ): Promise<RawGeminiOutput>;

  /**
   * Generates a 768-dimensional embedding vector for the provided text
   */
  generateEmbedding(
    text: string,
    options?: EmbeddingCallOptions
  ): Promise<number[]>;

  /**
   * Returns primary model ID configured for this provider
   */
  getDefaultModelId(): string | undefined;

  /**
   * Returns primary embedding model ID configured for this provider
   */
  getDefaultEmbeddingModelId?(): string | undefined;
}
