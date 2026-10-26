import { notFound } from "next/navigation";

// Any unknown URL renders the localized 404 page (with a real 404 status).
export default function UnknownPage() {
  notFound();
}
