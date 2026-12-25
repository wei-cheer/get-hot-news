export interface NewsItem {
  title: string;
  url: string;
  source: string;
  sourceName: string;
  summary?: string;
  heat?: number;
  publishedAt?: string;
  category?: string;
  author?: string;
}

export interface SourceMeta {
  id: string;
  name: string;
  category: 'hotlist' | 'news' | 'search';
  description: string;
}

export interface SourceResult {
  source: string;
  sourceName: string;
  items: NewsItem[];
  fetchedAt: string;
}
