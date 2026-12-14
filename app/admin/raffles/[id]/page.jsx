import { AdminRaffle } from "@/components/AdminRaffles";
export const metadata = { title: "Розыгрыш" };
export default async function Page({ params }) { const { id } = await params; return <AdminRaffle key={id} id={id} />; }
