<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

use function Laravel\Prompts\password;

class CreateAdminUser extends Command
{
    protected $signature = 'admin:create {email} {--name=}';

    protected $description = 'Create or update a portfolio administrator account';

    public function handle(): int
    {
        $hasInteractiveTerminal = defined('STDIN')
            && function_exists('stream_isatty')
            && stream_isatty(STDIN);
        if (! $this->input->isInteractive() || ! $hasInteractiveTerminal) {
            $this->error('Run this command in an interactive terminal to enter the password securely.');

            return self::FAILURE;
        }

        $email = strtolower(trim((string) $this->argument('email')));
        $emailValidator = Validator::make(['email' => $email], ['email' => ['required', 'email']]);
        if ($emailValidator->fails()) {
            $this->error('Enter a valid email address.');

            return self::FAILURE;
        }

        $name = trim((string) ($this->option('name') ?: 'Portfolio Administrator'));
        $password = password('Administrator password (12+ characters)');
        if (strlen($password) < 12) {
            $this->error('The administrator password must be at least 12 characters.');

            return self::FAILURE;
        }

        if ($password !== password('Confirm administrator password')) {
            $this->error('The passwords do not match.');

            return self::FAILURE;
        }

        User::query()->updateOrCreate(
            ['email' => $email],
            ['name' => $name, 'password' => $password, 'is_admin' => true],
        );

        $this->info('Administrator account saved.');

        return self::SUCCESS;
    }
}
