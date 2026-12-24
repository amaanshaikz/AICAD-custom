import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChatView } from "@/components/chat-view";
import { getChat } from "@/lib/data";

export default function ChatPage({ params }: PageProps<"/chat/[id]">) {
  return (
    <Suspense fallback={<ChatSkeleton />}>
      <ChatLoader params={params} />
    </Suspense>
  );
}

async function ChatLoader({ params }: { params: PageProps<"/chat/[id]">["params"] }) {
  const { id } = await params;
  const chat = await getChat(id);
  if (!chat) notFound();
  return <ChatView key={chat.id} initial={chat} mock={process.env.AI_MODE === "mock"} />;
}

function ChatSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-6 pt-20">
      {[60, 85, 40].map((w) => (
        <div key={w} className="h-4 animate-pulse rounded bg-hover" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}
