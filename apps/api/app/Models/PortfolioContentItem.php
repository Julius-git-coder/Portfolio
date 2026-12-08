<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'section',
    'slug',
    'content',
    'is_published',
    'is_deleted',
    'sort_order',
    'created_by',
    'updated_by',
])]
class PortfolioContentItem extends Model
{
    public const SECTIONS = [
        'projects',
        'experience',
        'skills',
        'about-profile',
        'about-journey',
        'about-values',
        'about-interests',
        'contact-info',
        'social-links',
        'home',
        'home-stats',
        'about-stats',
        'skills-stats',
        'experience-stats',
    ];

    protected function casts(): array
    {
        return [
            'content' => 'array',
            'is_published' => 'boolean',
            'is_deleted' => 'boolean',
            'sort_order' => 'integer',
        ];
    }
}
