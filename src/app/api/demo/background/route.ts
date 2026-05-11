import { inngest } from "@/inngest/client";

export async function POST() {
   await inngest.send({
    name: "app/task.created",
    data:{},
   });
    return Response.json({status: "started"}); 
}