export const SHOWCASE_PROJECT_TYPES = ['thesis', 'pbl', 'capstone', 'other'] as const;
export type ShowcaseProjectType = typeof SHOWCASE_PROJECT_TYPES[number];

export const SHOWCASE_TYPE_LABELS: Record<ShowcaseProjectType, string> = {
  thesis: 'Thesis',
  pbl: 'PBL',
  capstone: 'Capstone',
  other: 'Other',
};

export type ShowcasePostStatus = 'pending' | 'approved' | 'rejected' | 'hidden';

export const SHOWCASE_LIMITS = {
  titleMin: 3,
  titleMax: 120,
  bodyMin: 10,
  bodyMax: 4000,
  tags: 5,
  tagLength: 30,
  teamMax: 500,
  links: 3,
  linkLabelMax: 60,
  linkUrlMax: 300,
  photos: 4,
  altMax: 200,
  reasonMax: 500,
  pendingPosts: 3,
} as const;

/** A small photo as the feed returns it. */
export interface ShowcaseFeedPhoto {
  thumb_key: string;
  width: number;
  height: number;
  alt: string | null;
}

/** One card of the feed (get_showcase_feed). */
export interface ShowcaseFeedPost {
  id: string;
  author_id: string;
  author_name: string;
  author_program: string | null;
  /** A Google profile photo (lh3.googleusercontent.com) or null; the database refuses anything else. */
  author_avatar_url: string | null;
  author_year_level: number | null;
  title: string;
  excerpt: string;
  /** True when the body is longer than the excerpt. */
  has_more: boolean;
  project_type: ShowcaseProjectType;
  tags: string[];
  published_at: string;
  photo_count: number;
  photos: ShowcaseFeedPhoto[];
  like_count: number;
  /** Always false for signed-out visitors. */
  liked_by_me: boolean;
}

export interface ShowcaseFeedCursor {
  publishedAt: string;
  id: string;
}

export interface ShowcaseLink {
  url: string;
  label: string | null;
}

export interface ShowcaseMedia {
  id: string;
  object_key: string;
  thumb_key: string;
  width: number;
  height: number;
  alt_text: string | null;
  position: number | null;
}

/** A whole post, read when it is opened, edited or reviewed. */
export interface ShowcasePost {
  id: string;
  author_name: string;
  author_program: string | null;
  author_avatar_url: string | null;
  author_year_level: number | null;
  title: string;
  body: string;
  project_type: ShowcaseProjectType;
  tags: string[];
  team_members: string | null;
  links: ShowcaseLink[];
  status: ShowcasePostStatus;
  rejection_reason: string | null;
  reviewed_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  like_count: number;
  showcase_media: ShowcaseMedia[];
}

/** Who made a post, as the feed shows it; opens the author view. */
export interface ShowcaseAuthor {
  id: string;
  name: string;
  program: string | null;
  avatarUrl: string | null;
  yearLevel: number | null;
}

export function authorOf(post: ShowcaseFeedPost): ShowcaseAuthor {
  return {
    id: post.author_id,
    name: post.author_name,
    program: post.author_program,
    avatarUrl: post.author_avatar_url,
    yearLevel: post.author_year_level,
  };
}

/** Feed filters beside the project type: one tag, or one student's projects. */
export interface ShowcaseFeedFilters {
  tag: string | null;
  author: string | null;
}

/** What get_showcase_author_details returns to reviewers (devcom_head, officer). */
export interface ShowcaseAuthorDetails {
  author_id: string;
  full_name: string | null;
  email: string | null;
  student_number: string | null;
  program: string | null;
  year_level: number | null;
  section: string | null;
  avatar_url: string | null;
  profile_status: string | null;
  published_posts: number;
  pending_posts: number;
  rejected_posts: number;
}

export type ShowcaseReviewCounts = Record<ShowcasePostStatus, number>;

/** What the composer sends to submit_showcase_post / update_own_showcase_post. */
export interface ShowcaseDraft {
  title: string;
  body: string;
  projectType: ShowcaseProjectType;
  tags: string[];
  teamMembers: string;
  links: ShowcaseLink[];
  mediaIds: string[];
  mediaAlts: string[];
}

/** What POST /api/showcase/media returns. */
export interface UploadedShowcasePhoto {
  id: string;
  objectKey: string;
  thumbKey: string;
  width: number;
  height: number;
  bytes: number;
  thumbBytes: number;
}
