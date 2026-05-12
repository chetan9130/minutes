import {inngest} from "@/inngest/client";

export async function POST(){
    await inngest.send({
        name:"demo/error",
        data:{message:"This is a demo error from Inngest!"}
    });
    return  Response.json({ status : "Inngest error sent!" });

}