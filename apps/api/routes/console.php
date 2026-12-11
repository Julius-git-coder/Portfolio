<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('career-agent:purge-expired-cvs')
    ->dailyAt('02:00')
    ->withoutOverlapping();

Schedule::command('career-agent:purge-expired-preparations')
    ->dailyAt('02:00')
    ->withoutOverlapping();

Schedule::command('career-agent:sync-sources')
    ->dailyAt('06:00')
    ->withoutOverlapping();
