<?php

namespace App\Services\CareerAgent;

class CareerAgentInputSanitizer
{
    public function redactContactDetails(string $text): string
    {
        $redacted = preg_replace([
            '/(?<![\w.+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}(?![\w.-])/iu',
            '/(?<!\d)(?:\+?\d{1,3}[\s().-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]\d{3,4}(?!\d)/u',
            '/(?<!\w)\d{1,6}\s+(?:[\p{L}\d.\'-]+\s+){0,5}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way)\b(?:\s+(?:apt|apartment|suite|unit|#)\s*[\p{L}\d-]+)?/iu',
            '/\b(?:https?:\/\/|www\.)\S+/iu',
        ], '[redacted]', $text);

        if ($redacted === null) {
            throw new \UnexpectedValueException('Could not sanitize Career Agent input.');
        }

        return $redacted;
    }
}
