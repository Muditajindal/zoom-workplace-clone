import MeetingRoomClient from "./MeetingRoomClient";

export const instant = false;

type PageProps = {
  params: Promise<{
    meetingId: string;
  }>;
};

export default async function MeetingRoomPage({ params }: PageProps) {
  const { meetingId } = await params;

  return <MeetingRoomClient meetingId={meetingId} />;
}