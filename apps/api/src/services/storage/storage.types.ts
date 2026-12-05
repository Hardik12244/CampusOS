export interface StorageUploadInput {
  key: string;
  buffer: Buffer;
  contentType: string;
  visibility?: "public" | "private";
}

export interface StorageUploadResult {
  key: string;
  url: string;
}

export interface StorageAdapter {
  uploadObject(input: StorageUploadInput): Promise<StorageUploadResult>;
  readObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
}
