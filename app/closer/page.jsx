import { PeoplePage } from '../people';

export const dynamic = 'force-dynamic';

export default function Page({ searchParams }) {
  return <PeoplePage searchParams={searchParams} kind="closer" />;
}
