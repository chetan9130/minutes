import { generateText } from "ai";
import { google } from "@ai-sdk/google";

export async function POST() {
    const response = await generateText({
        model: google('gemini-2.5-flash'),
        prompt:"Write a haiku about the ocean",
        experimental_telemetry: {isEnabled:true, 
            recordInputs: true, // Record the inputs to the function
            recordOutputs: true, // Record the outputs from the function
           // customData: { demo: "blocking-api" }
        } // Example of adding custom telemetry data
        
    });
    return Response.json({response}); 
}