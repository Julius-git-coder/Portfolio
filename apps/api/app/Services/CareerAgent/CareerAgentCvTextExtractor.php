<?php

namespace App\Services\CareerAgent;

use DOMDocument;
use DOMXPath;
use RuntimeException;
use Smalot\PdfParser\Parser;
use ZipArchive;

class CareerAgentCvTextExtractor
{
    private const MAX_CV_BYTES = 4 * 1024 * 1024;

    private const MAX_PDF_PAGES = 10;

    private const MAX_DOCX_XML_BYTES = 8 * 1024 * 1024;

    private const MAX_DOCX_EXPANDED_BYTES = 20 * 1024 * 1024;

    private const MAX_DOCX_ENTRIES = 1000;

    private const MAX_TEXT_CHARACTERS = 50000;

    /**
     * @return array{text: string, page_count: int|null, truncated: bool}
     */
    public function extract(string $mimeType, string $contents): array
    {
        if (strlen($contents) > self::MAX_CV_BYTES) {
            throw new CareerAgentCvTextExtractionException('The stored CV exceeds the supported 4 MB size limit.');
        }

        $result = match ($mimeType) {
            'application/pdf' => $this->extractPdf($contents),
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => $this->extractDocx($contents),
            default => throw new CareerAgentCvTextExtractionException('Text extraction supports PDF and DOCX documents only.'),
        };

        $text = $this->normalizeText($result['text']);
        if ($text === '') {
            throw new CareerAgentCvTextExtractionException(
                'No readable text was found. Scanned PDFs require OCR, which is not supported.',
            );
        }

        $isTextTruncated = mb_strlen($text, 'UTF-8') > self::MAX_TEXT_CHARACTERS;

        return [
            'text' => $isTextTruncated
                ? mb_substr($text, 0, self::MAX_TEXT_CHARACTERS, 'UTF-8')
                : $text,
            'page_count' => $result['page_count'],
            'truncated' => $result['truncated'] || $isTextTruncated,
        ];
    }

    /**
     * @return array{text: string, page_count: int|null, truncated: bool}
     */
    private function extractPdf(string $contents): array
    {
        try {
            $document = (new Parser)->parseContent($contents);
            $pages = $document->getPages();
            $text = [];

            foreach (array_slice($pages, 0, self::MAX_PDF_PAGES) as $page) {
                $pageText = trim($page->getText());
                if ($pageText !== '') {
                    $text[] = $pageText;
                }
            }
        } catch (\Exception $exception) {
            throw new CareerAgentCvTextExtractionException(
                'The PDF could not be read. Use an unencrypted, text-based PDF.',
                previous: $exception,
            );
        }

        return [
            'text' => implode("\n\n", $text),
            'page_count' => count($pages),
            'truncated' => count($pages) > self::MAX_PDF_PAGES,
        ];
    }

    /**
     * @return array{text: string, page_count: int|null, truncated: bool}
     */
    private function extractDocx(string $contents): array
    {
        $temporaryFile = tempnam(sys_get_temp_dir(), 'career-agent-cv-');
        if (! is_string($temporaryFile)) {
            throw new RuntimeException('A temporary file for local CV extraction could not be created.');
        }

        $zip = new ZipArchive;
        $opened = false;

        try {
            if (file_put_contents($temporaryFile, $contents, LOCK_EX) !== strlen($contents)) {
                throw new RuntimeException('The temporary CV file could not be written.');
            }
            if (! chmod($temporaryFile, 0600)) {
                throw new RuntimeException('The temporary CV file could not be secured.');
            }

            if ($zip->open($temporaryFile, ZipArchive::RDONLY) !== true) {
                throw new CareerAgentCvTextExtractionException('The DOCX file is not a readable Office document.');
            }
            $opened = true;

            if ($zip->numFiles > self::MAX_DOCX_ENTRIES) {
                throw new CareerAgentCvTextExtractionException('The DOCX contains too many archive entries to process.');
            }

            $expandedBytes = 0;
            for ($index = 0; $index < $zip->numFiles; $index++) {
                $entry = $zip->statIndex($index);
                if (! is_array($entry) || ! is_int($entry['size'] ?? null) || $entry['size'] < 0) {
                    throw new CareerAgentCvTextExtractionException('The DOCX archive contains invalid file metadata.');
                }

                $expandedBytes += $entry['size'];
                if ($expandedBytes > self::MAX_DOCX_EXPANDED_BYTES) {
                    throw new CareerAgentCvTextExtractionException('The DOCX expands beyond the supported size limit.');
                }
            }

            $documentIndex = $zip->locateName('word/document.xml');
            if (! is_int($documentIndex)) {
                throw new CareerAgentCvTextExtractionException('The DOCX does not contain a readable document body.');
            }

            $documentMetadata = $zip->statIndex($documentIndex);
            if (
                ! is_array($documentMetadata)
                || ! is_int($documentMetadata['size'] ?? null)
                || $documentMetadata['size'] > self::MAX_DOCX_XML_BYTES
            ) {
                throw new CareerAgentCvTextExtractionException('The DOCX document body exceeds the supported size limit.');
            }

            $xml = $zip->getFromIndex($documentIndex);
            if (! is_string($xml) || strlen($xml) > self::MAX_DOCX_XML_BYTES) {
                throw new CareerAgentCvTextExtractionException('The DOCX document body could not be read safely.');
            }

            $text = $this->extractDocxParagraphs($xml);

            if (! $zip->close()) {
                throw new RuntimeException('The temporary DOCX archive could not be closed.');
            }
            $opened = false;
        } finally {
            $closeFailed = $opened && ! $zip->close();
            if (is_file($temporaryFile) && ! unlink($temporaryFile)) {
                throw new RuntimeException('The temporary CV extraction file could not be removed.');
            }
            if ($closeFailed) {
                throw new RuntimeException('The temporary DOCX archive could not be closed.');
            }
        }

        return [
            'text' => $text,
            'page_count' => null,
            'truncated' => false,
        ];
    }

    private function extractDocxParagraphs(string $xml): string
    {
        if (preg_match('/<!DOCTYPE|<!ENTITY/i', $xml) === 1) {
            throw new CareerAgentCvTextExtractionException('The DOCX contains unsupported XML declarations.');
        }

        $previousErrorMode = libxml_use_internal_errors(true);
        $document = new DOMDocument;

        try {
            $loaded = $document->loadXML($xml, LIBXML_NONET | LIBXML_COMPACT);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previousErrorMode);
        }

        if (! $loaded) {
            throw new CareerAgentCvTextExtractionException('The DOCX document body contains invalid XML.');
        }

        $xpath = new DOMXPath($document);
        $xpath->registerNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main');
        $paragraphs = $xpath->query('//w:p');
        if ($paragraphs === false) {
            throw new CareerAgentCvTextExtractionException('The DOCX document body could not be inspected.');
        }

        $lines = [];
        foreach ($paragraphs as $paragraph) {
            $textNodes = $xpath->query('.//w:t', $paragraph);
            if ($textNodes === false) {
                throw new CareerAgentCvTextExtractionException('The DOCX document text could not be read.');
            }

            $line = '';
            foreach ($textNodes as $textNode) {
                $line .= $textNode->textContent;
            }
            if (trim($line) !== '') {
                $lines[] = $line;
            }
        }

        return implode("\n", $lines);
    }

    private function normalizeText(string $text): string
    {
        $text = mb_scrub($text, 'UTF-8');
        $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $text) ?? '';

        return trim(preg_replace('/[ \t]+\n/u', "\n", $text) ?? '');
    }
}
