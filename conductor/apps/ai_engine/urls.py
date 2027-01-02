"""
AI Engine URL configuration.
"""

from django.urls import path
from . import views


urlpatterns = [
    path(
        'recommendations/',
        views.get_recommendations,
        name='ai-recommendations'
    ),
    path(
        'trending/',
        views.get_trending,
        name='ai-trending'
    ),
    path(
        'learning-stats/',
        views.get_learning_stats,
        name='ai-learning-stats'
    ),
    path(
        'popular-categories/',
        views.get_popular_categories,
        name='ai-popular-categories'
    ),
    path(
        'curriculum/',
        views.get_curriculum,
        name='ai-curriculum'
    ),
    path(
        'curriculum/<str:filename>/',
        views.get_module_content,
        name='ai-module-content'
    ),
    path(
        'curriculum/generate/',
        views.generate_curriculum,
        name='ai-curriculum-generate'
    ),

    # Phase 7: Quiz & Progress
    path(
        'quiz/<str:module_slug>/',
        views.get_quiz,
        name='ai-quiz'
    ),
    path(
        'quiz/<str:module_slug>/submit/',
        views.submit_quiz,
        name='ai-quiz-submit'
    ),
    path(
        'progress/',
        views.get_all_progress,
        name='ai-progress'
    ),
    path('summarize/', views.summarize_content, name='summarize_content'),
    path('voice/speak/', views.generate_speech, name='voice_speak'),
    path('proctor/analyze/', views.analyze_proctoring, name='proctor_analyze'),
    path('tutor/explain/', views.explain_code, name='explain_code'),
    path('agent/generate-plan/', views.generate_study_plan, name='generate_study_plan'),
    
    # Phase 6: Analytics & Challenges
    path('analytics/', views.get_user_analytics, name='user_analytics'),
    path('analytics/track/', views.track_activity, name='track_activity'),
    path('analytics/heatmap/', views.get_activity_heatmap, name='activity_heatmap'),
    path('challenges/', views.get_challenges, name='challenges'),
    path('challenges/generate-daily/', views.generate_daily_challenge, name='generate_daily_challenge'),
    path('challenges/<int:challenge_id>/join/', views.join_challenge, name='join_challenge'),
    path('challenges/stats/', views.get_challenge_stats, name='challenge_stats'),
    
    # Phase 7: Adaptive Learning Engine
    path('adaptive/skill-assessment/', views.assess_skill, name='skill_assessment'),
    path('adaptive/generate-path/', views.generate_learning_path, name='generate_learning_path'),
    path('adaptive/schedule/', views.get_learning_schedule, name='learning_schedule'),
    path('adaptive/adjust/', views.adjust_learning_path, name='adjust_learning_path'),
    path('adaptive/knowledge-gaps/', views.get_knowledge_gaps, name='knowledge_gaps'),
    path('adaptive/review-items/', views.get_review_items, name='review_items'),
    path('adaptive/ai-recommendations/', views.get_ai_recommendations, name='ai_recommendations'),
    
    # Phase 7: Smart Notifications
    path('notifications/', views.get_notifications, name='notifications'),
    path('notifications/stats/', views.get_notification_stats, name='notification_stats'),
    
    # Phase 34: God Mode AI
    path('world-models/state/', views.get_world_model_state, name='world_model_state'),
    path('causal/graph/', views.get_causal_graph, name='causal_graph'),
    
    # Phase 7.2: Test-Time Adaptation & Session APIs
    path('session/attempt/', views.record_session_attempt, name='record_session_attempt'),
    path('session/summary/', views.get_session_summary, name='get_session_summary'),
    path('session/end/', views.end_session, name='end_session'),
    path('user-model/', views.get_user_model, name='get_user_model'),
    
    # Phase 8: Knowledge Graph Visualization
    path('knowledge-graph/', views.get_knowledge_graph_visualization, name='knowledge_graph'),
    
    # Assessment endpoints
    path('assessments/<int:attempt_id>/answer/', views.submit_assessment_answer, name='submit_assessment_answer'),
    path('assessments/<int:attempt_id>/submit/', views.submit_assessment, name='submit_assessment'),
    
    # Phase 141: Vision AI & Multimodal Assessment
    path('multimodal/evaluate/', views.evaluate_multimodal_assessment_view, name='multimodal_evaluate'),
    
    # Practice Test Generation (Frontend Contract Parity)
    path('generate-test', views.generate_practice_test, name='ai_generate_test_bare'),
    path('generate-test/', views.generate_practice_test, name='ai_generate_test'),
    
    # IRT Calibration Endpoint
    path('irt-calibrate/', views.irt_calibrate, name='irt_calibrate'),
]