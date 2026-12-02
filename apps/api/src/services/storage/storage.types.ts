export interface StorageUploadInput {
  key: string;
  buffer: Buffer;
  contentType: string;
}

export interface StorageUploadResult {
  key: string;
  url: string;
}

export interface StorageAdapter {
  uploadObject(input: StorageUploadInput): Promise<StorageUploadResult>;
  deleteObject(key: string): Promise<void>;
}
