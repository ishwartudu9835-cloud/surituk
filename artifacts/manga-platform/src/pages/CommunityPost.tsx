import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { PostCard, type Post } from "@/components/CommunityPosts";
import { Skeleton } from "@/components/ui/skeleton";

/** A single community post with its comments open — where comment notifications lead. */
export default function CommunityPostPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error } = useQuery({ queryKey: ["community-post", id], queryFn: () => api<Post>(`/community/posts/${id}`), retry: false });
  return (
    <div className="container px-4 py-8 max-w-2xl">
      <Link href="/community" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-5">
        <ArrowLeft className="w-4 h-4" /> Community
      </Link>
      {isLoading && <Skeleton className="h-48 rounded-2xl" />}
      {error && <div className="text-center py-16 text-muted-foreground border border-dashed border-border rounded-2xl">This post was removed or isn't available.</div>}
      {data && <PostCard post={data} index={0} openComments />}
    </div>
  );
}
